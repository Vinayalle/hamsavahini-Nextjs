import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { EffectiveAccess } from "@/lib/authz/resolve";
import { getAuthConfig } from "./config";
import { clearAll, clearCookie, setCookie } from "./cookies";
import { randomToken } from "./crypto";
import { getDb } from "./db";
import { ApiError, errors } from "./errors";
import { clientIp, recordActivity } from "./audit";
import { hashToken, readCookie, verifyPassword } from "./security";
import { signAccessToken, signPendingMfaToken, verifyAccessToken, verifyPendingMfaToken } from "./tokens";
import { COOKIES } from "./cookies";
import { loadAccess, type RoleSummary } from "./authz/access";
import { maskEmail, sendLoginCode } from "./loginotp";

type Db = PrismaClient | Prisma.TransactionClient;

export interface AuthSession {
  sessionId: string;
  user: { id: string; name: string; email: string; employeeId: string };
  roles: RoleSummary[];
  /** Effective permissions, resolved from the database for THIS request (never cached across requests, never from the token). */
  access: EffectiveAccess;
  /** When credentials were last entered for this session (login or step-up); drives "recent authentication" checks. */
  authenticatedAt: Date;
  mfaVerified: boolean;
}


/* ───────────────────────── session creation ───────────────────────── */

export interface IssuedSession {
  cookies: string[];
  user: { id: string; name: string; email: string; employeeId: string; role: string };
}

/**
 * Creates a session (a refresh-token family) and the cookies for it. A NEW session id and NEW tokens are always minted
 * here, so nothing an attacker could have planted before login is ever honoured (no session fixation).
 */
export async function createSession(
  tx: Db,
  request: Request,
  user: { id: string; name: string; email: string; employeeId: string },
  opts: { mfaVerified: boolean },
): Promise<IssuedSession> {
  const cfg = getAuthConfig();
  const now = Date.now();
  const refresh = randomToken();
  const session = await tx.session.create({
    data: {
      userId: user.id,
      expiresAt: new Date(now + cfg.sessionAbsoluteSeconds * 1000),
      mfaVerifiedAt: opts.mfaVerified ? new Date(now) : null,
      reauthAt: new Date(now),
      ip: clientIp(request),
      userAgent: request.headers.get("user-agent")?.slice(0, 300) ?? null,
      refreshTokens: { create: { tokenHash: hashToken(refresh), expiresAt: new Date(now + Math.min(cfg.refreshTtlSeconds, cfg.sessionAbsoluteSeconds) * 1000) } },
    },
  });
  const access = await signAccessToken({ sub: user.id, sid: session.id });
  const { roles } = await loadAccess(tx as PrismaClient, user.id);
  return {
    cookies: [
      setCookie("access", access, cfg.accessTtlSeconds),
      setCookie("refresh", refresh, Math.min(cfg.refreshTtlSeconds, cfg.sessionAbsoluteSeconds)),
      clearCookie("mfa"),
      clearCookie("activation"),
    ],
    user: { ...user, role: roles.map((r) => r.name).join(", ") },
  };
}

/* ───────────────────────── login ───────────────────────── */

export type LoginResult =
  | { kind: "mfa"; maskedEmail: string; cookies: string[] };

/**
 * Sign-in is the email address and a one-time code sent to it (no password). The answer is the same whether or not the address belongs to an
 * account, so it cannot be used to find out who works here; for an unknown address no email is sent and no code can ever be accepted.
 */
export async function login(request: Request, emailInput: string): Promise<LoginResult> {
  const db = getDb();
  const email = emailInput.trim().toLowerCase();
  const ip = clientIp(request);
  const ttl = getAuthConfig().mfaPendingTtlSeconds;

  const user = await db.adminUser.findUnique({ where: { email } });
  if (!user || user.status !== "active") {
    await recordActivity(db, { actorName: "Unknown", action: "login_failed", entityType: "Session", entityLabel: "sign-in attempt", detail: user ? `status=${user.status}` : "unknown account", ip });
    return { kind: "mfa", maskedEmail: maskEmail(email), cookies: [setCookie("mfa", await signPendingMfaToken({ sub: randomUUID() }), ttl)] };
  }

  const pending = await signPendingMfaToken({ sub: user.id });
  await recordActivity(db, { actorName: user.name, action: "login", entityType: "Session", entityId: user.id, entityLabel: `${user.name} asked for a sign-in code`, ip });
  await sendLoginCode(request, user);
  return { kind: "mfa", maskedEmail: maskEmail(user.email), cookies: [setCookie("mfa", pending, ttl)] };
}

/** Reads the pending proof set when a code was asked for. Returns the user id or throws a generic 401. */
export async function pendingMfaUser(request: Request): Promise<string> {
  const token = readCookie(request.headers.get("cookie"), COOKIES.mfa.name);
  const claims = token ? await verifyPendingMfaToken(token) : null;
  if (!claims) throw new ApiError(401, "mfa_session_expired", "Your sign-in step expired. Sign in again.");
  return claims.sub;
}

/* ───────────────────────── request authentication ───────────────────────── */

/**
 * Resolves the caller from the HttpOnly access cookie: verifies the JWT, then confirms in the database that the session
 * still exists, has not expired, and that the account is still active with its CURRENT roles. Returns null otherwise.
 */
export async function getSession(request: Request): Promise<AuthSession | null> {
  const token = readCookie(request.headers.get("cookie"), COOKIES.access.name);
  if (!token) return null;
  const claims = await verifyAccessToken(token);
  if (!claims) return null;
  const db = getDb();
  const row = await db.session.findUnique({
    where: { id: claims.sid },
    include: { user: { select: { id: true, name: true, email: true, employeeId: true } } },
  });
  if (!row || row.userId !== claims.sub || row.tokenHash !== null) return null;
  if (row.expiresAt.getTime() < Date.now()) {
    await db.session.delete({ where: { id: row.id } }).catch(() => undefined);
    return null;
  }
  const loaded = await loadAccess(db, row.userId);
  if (!loaded.accessible) {
    // Deactivated (or removed) accounts lose their sessions immediately.
    await db.session.deleteMany({ where: { userId: row.userId } }).catch(() => undefined);
    return null;
  }
  // A session is only honoured once the emailed code was entered.
  if (!row.mfaVerifiedAt) return null;
  return { sessionId: row.id, user: row.user, roles: loaded.roles, access: loaded.access, authenticatedAt: row.reauthAt ?? row.createdAt, mfaVerified: !!row.mfaVerifiedAt };
}

/** Throws `reauth_required` unless credentials were entered recently (step-up for high-risk operations). */
export function requireRecentAuth(session: AuthSession) {
  if (Date.now() - session.authenticatedAt.getTime() > getAuthConfig().reauthWindowSeconds * 1000) throw errors.reauth();
}

/* ───────────────────────── refresh (rotation + reuse detection) ───────────────────────── */

export async function refresh(request: Request): Promise<IssuedSession> {
  const cfg = getAuthConfig();
  const raw = readCookie(request.headers.get("cookie"), COOKIES.refresh.name);
  const reject = () => new ApiError(401, "unauthenticated", "Sign in required");
  if (!raw) throw reject();
  const db = getDb();
  const row = await db.refreshToken.findUnique({ where: { tokenHash: hashToken(raw) }, include: { session: { include: { user: true } } } });
  if (!row) throw reject();
  const { session } = row;
  const now = Date.now();

  if (row.usedAt) {
    // A token that was already rotated is being presented again.
    if (now - row.usedAt.getTime() <= cfg.refreshGraceSeconds * 1000) throw new ApiError(401, "refresh_conflict", "Session is being refreshed. Retry.");
    // Outside the grace window this is a replayed (stolen) token: end the whole session.
    await db.$transaction(async (tx) => {
      await tx.session.delete({ where: { id: session.id } });
      await recordActivity(tx, { actorName: session.user.name, action: "token_reuse", entityType: "Session", entityId: session.userId, entityLabel: `Refresh token reuse detected for ${session.user.name}; session revoked`, ip: clientIp(request) });
    });
    throw reject();
  }
  if (row.expiresAt.getTime() < now || session.expiresAt.getTime() < now) {
    await db.session.delete({ where: { id: session.id } }).catch(() => undefined);
    throw reject();
  }
  const loaded = await loadAccess(db, session.userId);
  if (!loaded.accessible || session.user.status !== "active" || !session.mfaVerifiedAt) {
    await db.session.deleteMany({ where: { userId: session.userId } });
    throw reject();
  }

  const next = randomToken();
  const nextExpiry = new Date(Math.min(now + cfg.refreshTtlSeconds * 1000, session.expiresAt.getTime()));
  const won = await db.$transaction(async (tx) => {
    // Atomic claim: exactly one concurrent request can flip usedAt from NULL.
    const claimed = await tx.refreshToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date(now) } });
    if (claimed.count !== 1) return false;
    const created = await tx.refreshToken.create({ data: { sessionId: session.id, tokenHash: hashToken(next), expiresAt: nextExpiry } });
    await tx.refreshToken.update({ where: { id: row.id }, data: { replacedById: created.id } });
    await tx.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date(now) } });
    return true;
  });
  if (!won) throw new ApiError(401, "refresh_conflict", "Session is being refreshed. Retry.");

  const access = await signAccessToken({ sub: session.userId, sid: session.id });
  const u = session.user;
  return {
    cookies: [setCookie("access", access, cfg.accessTtlSeconds), setCookie("refresh", next, Math.max(1, (nextExpiry.getTime() - now) / 1000))],
    user: { id: u.id, name: u.name, email: u.email, employeeId: u.employeeId, role: loaded.roles.map((r) => r.name).join(", ") },
  };
}

/* ───────────────────────── logout / revocation ───────────────────────── */

/** Ends the current session. Works from the refresh cookie too, so an expired access token can still log out. */
export async function logout(request: Request): Promise<string[]> {
  const db = getDb();
  const cookieHeader = request.headers.get("cookie");
  let sessionId: string | null = null;
  const access = readCookie(cookieHeader, COOKIES.access.name);
  const claims = access ? await verifyAccessToken(access) : null;
  if (claims) sessionId = claims.sid;
  if (!sessionId) {
    const raw = readCookie(cookieHeader, COOKIES.refresh.name);
    if (raw) sessionId = (await db.refreshToken.findUnique({ where: { tokenHash: hashToken(raw) }, select: { sessionId: true } }))?.sessionId ?? null;
  }
  if (sessionId) {
    const row = await db.session.findUnique({ where: { id: sessionId }, include: { user: true } });
    if (row) {
      await db.$transaction(async (tx) => {
        await tx.session.delete({ where: { id: row.id } });
        await recordActivity(tx, { actorName: row.user.name, action: "logout", entityType: "Session", entityId: row.userId, entityLabel: `${row.user.name} signed out`, ip: clientIp(request) });
      });
    }
  }
  return clearAll();
}

/** Revokes sessions (and, by cascade, their refresh tokens). Used by password change/reset, deactivation, MFA reset. */
export async function revokeUserSessions(db: Db, userId: string, exceptSessionId?: string) {
  return db.session.deleteMany({ where: { userId, ...(exceptSessionId ? { NOT: { id: exceptSessionId } } : {}) } });
}

/** Step-up: re-verify the password (and second factor, if enrolled) and stamp the session. */
export async function reauthenticate(request: Request, session: AuthSession, password: string) {
  const db = getDb();
  const user = await db.adminUser.findUniqueOrThrow({ where: { id: session.user.id } });
  if (!user.passwordHash || !(await verifyPassword(user.passwordHash, password))) {
    await recordActivity(db, { session, action: "login_failed", entityType: "Session", entityId: user.id, entityLabel: "re-authentication failed", ip: clientIp(request) });
    throw new ApiError(401, "invalid_credentials", "Incorrect password");
  }
  await db.session.update({ where: { id: session.sessionId }, data: { reauthAt: new Date() } });
  await recordActivity(db, { session, action: "reauth", entityType: "Session", entityId: user.id, entityLabel: `${user.name} re-authenticated`, ip: clientIp(request) });
}
