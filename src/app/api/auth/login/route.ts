import { z } from "zod";
import { login } from "@/server/auth";
import { withCookies } from "@/server/cookies";
import { json, parseBody, route } from "@/server/http";

export const dynamic = "force-dynamic";

const body = z.object({ email: z.string().trim().min(1, "Email is required").max(254).email("Enter a valid email address") });

/** Step one of sign-in: the email address. A one-time code is emailed to an active account; the session starts only after the code (mfa/verify). */
export const POST = route(async (request) => {
  const { email } = await parseBody(request, body);
  const result = await login(request, email);
  return withCookies(json({ status: "mfa_required", maskedEmail: result.maskedEmail }), result.cookies);
});
