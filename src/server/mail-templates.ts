import "server-only";

/** Branded transactional emails. Plain-text alternative included for every message. Passwords are never sent. */

const BRAND = "Hamsavahin Aarth Mines LLP";
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(title: string, bodyHtml: string, footer = "If you did not expect this email, you can ignore it. No one at Hamsavahin will ever ask for your password or a code by phone or email."): string {
  return `<!doctype html><html><body style="margin:0;background:#f4f1ea;font-family:Segoe UI,Arial,sans-serif;color:#2a1a0e">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:10px;overflow:hidden;border:1px solid #e7e0d0">
<tr><td style="background:#2a180c;color:#d8b574;padding:18px 24px;font-size:18px;font-weight:600">${esc(BRAND)}</td></tr>
<tr><td style="padding:28px 24px"><h1 style="margin:0 0 14px;font-size:20px">${esc(title)}</h1>${bodyHtml}</td></tr>
<tr><td style="padding:16px 24px;background:#faf8f3;color:#665d4e;font-size:12px;line-height:1.5">${esc(footer)}</td></tr>
</table></td></tr></table></body></html>`;
}

const p = (s: string) => `<p style="margin:0 0 14px;line-height:1.55;font-size:15px">${s}</p>`;
const button = (url: string, label: string) =>
  `<p style="margin:22px 0"><a href="${esc(url)}" style="background:#8a5c2c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px;font-weight:600;display:inline-block">${esc(label)}</a></p>
<p style="margin:0 0 14px;font-size:12px;color:#665d4e;word-break:break-all">Or paste this link into your browser: ${esc(url)}</p>`;

export interface Rendered {
  subject: string;
  text: string;
  html: string;
}

export function otpEmail(name: string, code: string, minutes: number): Rendered {
  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  return {
    subject: `${BRAND}: your verification code`,
    text: `Hello ${name},\n\nYour Hamsavahin verification code is ${spaced}.\nIt expires in ${minutes} minutes and can be used once.\n\nIf you did not request this, ignore this email.\n`,
    html: layout("Verify your email", p(`Hello ${esc(name)},`) + p("Use this code to verify your email address and activate your account:") +
      `<p style="margin:18px 0;font-size:32px;letter-spacing:6px;font-weight:700;font-family:Consolas,monospace">${esc(spaced)}</p>` +
      p(`It expires in <strong>${minutes} minutes</strong> and can be used only once.`)),
  };
}

export function loginCodeEmail(name: string, code: string, minutes: number): Rendered {
  const half = Math.ceil(code.length / 2);
  const spaced = `${code.slice(0, half)} ${code.slice(half)}`;
  return {
    subject: `${BRAND}: your sign-in code`,
    text: `Hello ${name},\n\nYour Hamsavahin sign-in code is ${spaced}.\nIt expires in ${minutes} minutes and can be used once.\n\nIf you did not try to sign in, ignore this email and tell your administrator. Never share this code.\n`,
    html: layout("Your sign-in code", p(`Hello ${esc(name)},`) + p("Use this code to finish signing in to the Hamsavahin admin:") +
      `<p style="margin:18px 0;font-size:32px;letter-spacing:6px;font-weight:700;font-family:Consolas,monospace">${esc(spaced)}</p>` +
      p(`It expires in <strong>${minutes} minutes</strong> and can be used only once.`) + p("<strong>If you did not try to sign in, ignore this email and tell your administrator. Never share this code.</strong>")),
  };
}

export function invitationEmail(name: string, activateUrl: string, days: number): Rendered {
  return {
    subject: `You have been invited to the ${BRAND} admin`,
    text: `Hello ${name},\n\nYou have been invited to the Hamsavahin admin.\nOpen the link below, confirm your email with a one-time code, and choose your password (the invitation is valid for ${days} days):\n${activateUrl}\n`,
    html: layout("You are invited", p(`Hello ${esc(name)},`) + p("An administrator has invited you to the Hamsavahin admin. Verify your email with a one-time code, then choose your password.") +
      button(activateUrl, "Activate my account") + p(`This invitation is valid for ${days} days.`)),
  };
}

export function passwordResetEmail(name: string, resetUrl: string, minutes: number): Rendered {
  return {
    subject: `Reset your ${BRAND} admin password`,
    text: `Hello ${name},\n\nUse this link to reset your password (valid for ${minutes} minutes, single use):\n${resetUrl}\n\nIf you did not request this, ignore this email; your password has not been changed.\n`,
    html: layout("Reset your password", p(`Hello ${esc(name)},`) + p("We received a request to reset your password.") + button(resetUrl, "Choose a new password") +
      p(`The link is valid for <strong>${minutes} minutes</strong> and works once. If you did not ask for this, your password has not been changed.`)),
  };
}

export type SecurityNotice = "password_changed" | "password_reset_done" | "account_activated";
const NOTICE: Record<SecurityNotice, { subject: string; line: string }> = {
  password_changed: { subject: "Your password was changed", line: "The password for your Hamsavahin admin account was changed." },
  password_reset_done: { subject: "Your password was reset", line: "Your password was reset and all your sessions were signed out." },
  account_activated: { subject: "Your account is active", line: "Your Hamsavahin admin account was activated and your password was set." },
};

export function securityNoticeEmail(name: string, kind: SecurityNotice): Rendered {
  const n = NOTICE[kind];
  return {
    subject: `${BRAND}: ${n.subject}`,
    text: `Hello ${name},\n\n${n.line}\n\nIf this was not you, contact your administrator immediately.\n`,
    html: layout(n.subject, p(`Hello ${esc(name)},`) + p(esc(n.line)) + p("<strong>If this was not you, contact your administrator immediately.</strong>")),
  };
}

/**
 * "We received your request" confirmations for the three public website forms. They only repeat what the visitor typed, escaped, and the
 * subject is fixed (never built from visitor text). The footer says why the email arrived, because the address was typed into a public form.
 */
const FORM_FOOTER = "You received this email because this address was entered on a form at our website. If that was not you, you can ignore it.";
const row = (label: string, value: string) => `<tr><td style="padding:6px 12px 6px 0;color:#665d4e;font-size:14px;vertical-align:top">${esc(label)}</td><td style="padding:6px 0;font-size:14px"><strong>${esc(value)}</strong></td></tr>`;
const summary = (rows: [string, string][]) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 16px">${rows.map(([l, v]) => row(l, v)).join("")}</table>`;
const textRows = (rows: [string, string][]) => rows.map(([l, v]) => `${l}: ${v}`).join("\n");

export function enquiryReceivedEmail(name: string, subject: string): Rendered {
  const rows: [string, string][] = [["Subject", subject]];
  return {
    subject: `We received your message | ${BRAND}`,
    text: `Hello ${name},\n\nThank you for contacting ${BRAND}. We have received your message and a member of our team will reply by email.\n\n${textRows(rows)}\n\n${FORM_FOOTER}\n`,
    html: layout("We received your message", p(`Hello ${esc(name)},`) + p(`Thank you for contacting ${esc(BRAND)}. We have received your message and a member of our team will reply by email.`) + summary(rows), FORM_FOOTER),
  };
}

export function rfqReceivedEmail(name: string, d: { reference: string; requirement: string; quantity: string; incoterm: string; deliveryPort: string }): Rendered {
  const rows: [string, string][] = [["Reference", d.reference], ["Material", d.requirement], ["Quantity", d.quantity], ["Incoterm", d.incoterm], ["Delivery port", d.deliveryPort]];
  return {
    subject: `We received your quotation request ${d.reference} | ${BRAND}`,
    text: `Hello ${name},\n\nThank you. We have received your request for a quotation. Please quote the reference below if you write to us about it.\n\n${textRows(rows)}\n\nOur team will review it and reply by email with availability and pricing.\n\n${FORM_FOOTER}\n`,
    html: layout("We received your quotation request", p(`Hello ${esc(name)},`) + p("Thank you. We have received your request for a quotation. Please quote the reference below if you write to us about it.") + summary(rows) +
      p("Our team will review it and reply by email with availability and pricing."), FORM_FOOTER),
  };
}

export function applicationReceivedEmail(name: string, position: string): Rendered {
  const rows: [string, string][] = [["Position", position]];
  return {
    subject: `We received your application | ${BRAND}`,
    text: `Hello ${name},\n\nThank you for applying to ${BRAND}. We have received your application and will contact you if your profile matches the role.\n\n${textRows(rows)}\n\n${FORM_FOOTER}\n`,
    html: layout("We received your application", p(`Hello ${esc(name)},`) + p(`Thank you for applying to ${esc(BRAND)}. We have received your application and will contact you if your profile matches the role.`) + summary(rows), FORM_FOOTER),
  };
}

/**
 * The message the company mailbox receives when a visitor submits a form: who they are, what they asked, and (for a product) the product
 * and its link. Everything the visitor typed is escaped; line breaks are removed from anything that ends up in the subject.
 */
export interface StaffNotice {
  title: string;
  rows: [string, string | null | undefined][];
  message?: string;
  links?: { label: string; url: string }[];
}
const oneLine = (v: string) => v.replace(/[\r\n]+/g, " ").trim();
export function staffNotificationEmail(n: StaffNotice, subjectName: string): Rendered {
  const rows = n.rows.filter((r): r is [string, string] => !!r[1]);
  const links = n.links ?? [];
  const text = [n.title, "", ...rows.map(([l, v]) => `${l}: ${v}`), ...links.map((k) => `${k.label}: ${k.url}`), ...(n.message ? ["", "Message:", n.message] : []), "", "Reply to this email to answer the visitor directly."].join("\n");
  const table = `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 16px">${rows.map(([l, v]) => row(l, v)).join("")}${links.map((k) => `<tr><td style="padding:6px 12px 6px 0;color:#665d4e;font-size:14px;vertical-align:top">${esc(k.label)}</td><td style="padding:6px 0;font-size:14px"><a href="${esc(k.url)}" style="color:#7a5026;font-weight:700">${esc(k.url)}</a></td></tr>`).join("")}</table>`;
  const message = n.message ? `<p style="margin:0 0 6px;font-size:13px;color:#665d4e">Message</p><p style="margin:0 0 16px;padding:12px 14px;background:#faf8f3;border-radius:8px;font-size:15px;line-height:1.55;white-space:pre-wrap">${esc(n.message)}</p>` : "";
  return {
    subject: oneLine(`${n.title}${subjectName ? ` (from ${subjectName})` : ""}`).slice(0, 200),
    text,
    html: layout(n.title, table + message + p("Reply to this email to answer the visitor directly."), "This message was sent by the contact forms of your website."),
  };
}

/** Thank-you for a quote request about one product: names the product, links to it, and says the team will make contact. */
export function quoteReceivedEmail(name: string, productName: string, productUrl: string): Rendered {
  const rows: [string, string][] = [["Product", productName]];
  return {
    subject: `Thank you for your quote request: ${productName} | ${BRAND}`.replace(/[\r\n]+/g, " ").slice(0, 200),
    text: `Hello ${name},\n\nThank you for filling in the form for ${productName}. We have received your requirements and our team will contact you shortly.\n\n${textRows(rows)}\nProduct page: ${productUrl}\n\n${FORM_FOOTER}\n`,
    html: layout("Thank you for your quote request", p(`Hello ${esc(name)},`) + p(`Thank you for filling in the form for <strong>${esc(productName)}</strong>. We have received your requirements and our team will contact you shortly.`) + summary(rows) + button(productUrl, "View the product"), FORM_FOOTER),
  };
}
