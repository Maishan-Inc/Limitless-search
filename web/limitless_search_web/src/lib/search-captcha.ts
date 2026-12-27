import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { firstRow, query } from "./admin-db";
import { getCaptchaConfig, verifyCaptchaToken, type CaptchaConfig } from "./captcha";
import type { HomeSearchType } from "./home-search";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const scope = (config: CaptchaConfig, type: HomeSearchType, keyword: string) =>
  hash(JSON.stringify([config.provider, config.siteKey, type, keyword.trim()]));

export function captchaError(unavailable = false) {
  return Response.json({ error: unavailable ? "captcha_unavailable" : "captcha_failed",
    message: unavailable ? "Captcha service unavailable" : "Captcha validation failed" },
  { status: unavailable ? 503 : 403, headers: { "Cache-Control": "no-store" } });
}

// The provider proof is single-use. Grant one operation per source for this submission only.
export async function issueSearchTicket(request: Request, type: HomeSearchType, keyword: string, token: string) {
  const config = await getCaptchaConfig();
  if (config.provider === "none") return "";
  if (!(await verifyCaptchaToken(request, token, config)).ok) return null;
  const ticket = randomBytes(32).toString("hex");
  await query("DELETE FROM search_captcha_tickets WHERE expires_at <= NOW()");
  await query("INSERT INTO search_captcha_tickets(ticket_hash, scope_hash) VALUES (?, ?)", [hash(ticket), scope(config, type, keyword)]);
  return ticket;
}

export async function checkSearchCaptcha(request: Request, type: HomeSearchType, keyword: string, action: string, token?: string) {
  try {
    const config = await getCaptchaConfig();
    if (config.provider === "none") return action === "ai" ? captchaError(true) : null;
    const ticket = request.headers.get("x-search-ticket");
    if (!ticket) {
      // Existing API clients can still send a fresh provider proof directly.
      const result = await verifyCaptchaToken(request, request.headers.get("x-captcha-token") || token, config);
      return result.ok ? null : captchaError();
    }
    if (!/^[a-f0-9]{64}$/.test(ticket)) return captchaError();
    const used = await firstRow(
      `UPDATE search_captcha_tickets SET used_actions = array_append(used_actions, ?::text)
       WHERE ticket_hash = ? AND scope_hash = ? AND expires_at > NOW()
       AND NOT (?::text = ANY(used_actions)) RETURNING 1`,
      [action, hash(ticket), scope(config, type, keyword), action],
    );
    return used ? null : captchaError();
  } catch { return captchaError(true); }
}

// Legacy single-source endpoints each take a fresh provider token, never a multi-source ticket.
export function withSearchCaptcha(handler: (request: Request) => Promise<Response>) {
  return async (request: Request) => {
    try {
      const check = await verifyCaptchaToken(request, request.headers.get("x-captcha-token"));
      if (!check.ok) return captchaError();
    } catch { return captchaError(true); }
    return handler(request);
  };
}
