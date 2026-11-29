import "server-only";
import { randomBytes } from "node:crypto";
import { isIP } from "node:net";
import { cookies } from "next/headers";
import { allRows, firstRow, mutate, queryFirstRow, runStatement, toNumber, toStringValue } from "./admin-db";
import { discoverOIDC, hashOAuthValue, identityFields, isJsonObject, pkceChallenge, remoteJSON, safeReturnTo, verifyIDToken, type OIDCDiscovery } from "./oauth-oidc";
import { getOAuthSettings, oauthCallbackURL, oauthConfigSignature, SESSION_TTL_MS, USER_SESSION_COOKIE, validateOAuthSettings } from "./oauth-settings";
import { MemberAuthError, type OAuthSettings, type SiteUser, type UserWorkspace } from "./member-types";
import type { LoginCaptchaConfig } from "./member-captcha-types";

const randomToken = () => randomBytes(32).toString("base64url");
const validToken = (value: string) => /^[A-Za-z0-9_-]{43}$/.test(value);
const discoveryCache = new Map<string, { value: OIDCDiscovery; expires: number }>();
export async function providerDiscovery(issuer: string, signal?: AbortSignal) {
  throwIfCancelled(signal);
  const cached = discoveryCache.get(issuer);
  if (cached && cached.expires > Date.now()) return cached.value;
  const value = await discoverOIDC(issuer, fetch, signal);
  if (discoveryCache.size > 4) discoveryCache.clear();
  discoveryCache.set(issuer, { value, expires: Date.now() + 5 * 60 * 1000 });
  return value;
}

export function mapSiteUser(row: Record<string, unknown>): SiteUser {
  return {
    id: toNumber(row.id), issuer: toStringValue(row.issuer), subject: toStringValue(row.subject),
    username: toStringValue(row.username), nickname: toStringValue(row.nickname), displayName: toStringValue(row.display_name),
    email: row.email ? toStringValue(row.email) : null, avatar: row.avatar_url ? toStringValue(row.avatar_url) : null,
    upstreamGroup: row.upstream_group ? toStringValue(row.upstream_group) : null,
    upstreamLevel: row.upstream_level !== null && row.upstream_level !== undefined ? toNumber(row.upstream_level) : null,
    level: toNumber(row.level), groupName: toStringValue(row.group_name), status: row.status === "banned" ? "banned" : "active",
    createdAt: toStringValue(row.created_at), lastLoginAt: toStringValue(row.last_login_at),
  };
}

const loginLocale = (locale: string) => ["zh", "zh-TW", "en", "ja", "ru", "fr"].includes(locale) ? locale : "zh";
function throwIfCancelled(signal?: AbortSignal) {
  if (signal?.aborted) throw new MemberAuthError("invalid_state");
}
async function enforceOAuthRequestRate(ip: string, kind: "start" | "config") {
  const visitor = ip.trim().slice(0, 128) || "unknown";
  const identity = kind === "start" ? visitor : `oauth-config:${visitor}`;
  const rate = await firstRow(`INSERT INTO site_auth_throttles(identity_hash) VALUES (?)
    ON CONFLICT(identity_hash) DO UPDATE SET attempts=CASE WHEN site_auth_throttles.window_start < NOW()-INTERVAL '1 minute' THEN 1 ELSE site_auth_throttles.attempts+1 END,
    window_start=CASE WHEN site_auth_throttles.window_start < NOW()-INTERVAL '1 minute' THEN NOW() ELSE site_auth_throttles.window_start END RETURNING attempts`, [hashOAuthValue(identity)]);
  if (toNumber(rate?.attempts) > (kind === "start" ? 30 : 60)) throw new MemberAuthError("rate_limited");
}
async function fetchLoginCaptcha(config: OAuthSettings, discovery: OIDCDiscovery, locale: string, signal?: AbortSignal): Promise<LoginCaptchaConfig> {
  throwIfCancelled(signal);
  if (!discovery.human_verification_config_endpoint) return { enabled: false, provider: "off" };
  const url = new URL(discovery.human_verification_config_endpoint);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", oauthCallbackURL(config));
  url.searchParams.set("locale", loginLocale(locale));
  let json: Awaited<ReturnType<typeof remoteJSON>>;
  try { json = await remoteJSON(url.href, { signal }); } catch { throwIfCancelled(signal); throw new MemberAuthError("captcha_unavailable"); }
  throwIfCancelled(signal);
  const action = isJsonObject(json.actions) ? json.actions.oauth_login : null;
  if (!isJsonObject(action) || typeof action.enabled !== "boolean" || typeof action.provider !== "string") throw new MemberAuthError("captcha_unavailable");
  if (action.provider === "off" && !action.enabled) return { enabled: false, provider: "off" };
  if (!action.enabled || !["turnstile", "hcaptcha", "recaptcha", "geetest_v4"].includes(action.provider)) throw new MemberAuthError("captcha_unavailable");
  const siteKey = typeof action.site_key === "string" && action.site_key.length <= 512 ? action.site_key : "";
  const captchaId = typeof action.captcha_id === "string" && action.captcha_id.length <= 512 ? action.captcha_id : "";
  if (action.provider === "geetest_v4" ? !captchaId : !siteKey) throw new MemberAuthError("captcha_unavailable");
  return { enabled: true, provider: action.provider as LoginCaptchaConfig["provider"], siteKey, captchaId, sessionId: typeof json.session_id === "string" && /^[0-9a-f-]{36}$/i.test(json.session_id) ? json.session_id : undefined, locale: typeof json.locale === "string" ? json.locale.slice(0, 32) : undefined };
}
export async function getOAuthLoginCaptcha(settings: OAuthSettings, locale = "zh", ip = "unknown", signal?: AbortSignal) {
  throwIfCancelled(signal);
  const config = validateOAuthSettings(settings);
  if (!config.enabled) throw new MemberAuthError("disabled");
  await enforceOAuthRequestRate(ip, "config");
  return fetchLoginCaptcha(config, await providerDiscovery(config.issuer, signal), locale, signal);
}
async function verifyLoginCaptcha(config: OAuthSettings, discovery: OIDCDiscovery, ip: string, locale: string, proof?: string, sessionId?: string, signal?: AbortSignal) {
  const captcha = await fetchLoginCaptcha(config, discovery, locale, signal);
  if (!captcha.enabled) return;
  if (!proof) throw new MemberAuthError("captcha_required");
  if (proof.length > 8192 || !discovery.human_verification_endpoint) throw new MemberAuthError("captcha_failed");
  const body = new URLSearchParams({ redirect_uri: oauthCallbackURL(config) });
  if (isIP(ip)) body.set("remote_ip", ip);
  const headers = new Headers({ "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", "X-Captcha-Token": proof, "X-MX-Locale": loginLocale(locale), Authorization: `Basic ${Buffer.from(`${encodeURIComponent(config.clientId)}:${encodeURIComponent(config.clientSecret)}`).toString("base64")}` });
  if (sessionId && /^[0-9a-f-]{36}$/i.test(sessionId)) headers.set("X-Captcha-Session-ID", sessionId);
  let result: Awaited<ReturnType<typeof remoteJSON>>;
  try { result = await remoteJSON(discovery.human_verification_endpoint, { method: "POST", headers, body, signal }, fetch, [400]); } catch { throwIfCancelled(signal); throw new MemberAuthError("captcha_unavailable"); }
  throwIfCancelled(signal);
  if (result.ok !== true) throw new MemberAuthError("captcha_failed");
}

export async function beginOAuthLogin(settings: OAuthSettings, browserCookie: string, returnTo: string, ip: string, locale = "zh", proof?: string, captchaSession?: string, signal?: AbortSignal) {
  throwIfCancelled(signal);
  const config = validateOAuthSettings(settings);
  if (!config.enabled) throw new MemberAuthError("disabled");
  await enforceOAuthRequestRate(ip, "start");
  const discovery = await providerDiscovery(config.issuer, signal);
  await verifyLoginCaptcha(config, discovery, ip, locale, proof, captchaSession, signal);
  throwIfCancelled(signal);
  if (oauthConfigSignature(validateOAuthSettings(await getOAuthSettings())) !== oauthConfigSignature(config)) throw new MemberAuthError("invalid_state");
  const state = randomToken(), nonce = randomToken(), verifier = randomToken();
  const browser = validToken(browserCookie) ? browserCookie : randomToken();
  await mutate(async db => {
    throwIfCancelled(signal);
    await runStatement(db, "DELETE FROM site_oauth_attempts WHERE state_hash IN (SELECT state_hash FROM site_oauth_attempts WHERE expires_at <= NOW() LIMIT 100)");
    await runStatement(db, "DELETE FROM site_user_sessions WHERE id IN (SELECT id FROM site_user_sessions WHERE expires_at <= NOW() LIMIT 100)");
    await runStatement(db, "DELETE FROM site_auth_throttles WHERE identity_hash IN (SELECT identity_hash FROM site_auth_throttles WHERE window_start < NOW()-INTERVAL '1 day' LIMIT 100)");
    await runStatement(db, `INSERT INTO site_oauth_attempts(state_hash,browser_hash,config_signature,nonce,code_verifier,return_to,expires_at)
      VALUES (?,?,?,?,?,?,NOW()+INTERVAL '10 minutes')`, [hashOAuthValue(state), hashOAuthValue(browser), oauthConfigSignature(config), nonce, verifier, safeReturnTo(returnTo)]);
    throwIfCancelled(signal);
  });
  const url = new URL(discovery.authorization_endpoint);
  const params = { response_type: "code", client_id: config.clientId, redirect_uri: oauthCallbackURL(config), scope: config.scopes.join(" "), state, nonce, code_challenge: pkceChallenge(verifier), code_challenge_method: "S256", ui_locales: loginLocale(locale) };
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return { authorizationUrl: url.href, browserToken: browser };
}

export async function completeOAuthLogin(settings: OAuthSettings, input: { state: string; browser: string; code: string; error?: string; previousSession?: string }) {
  const config = validateOAuthSettings(settings);
  if (!config.enabled) throw new MemberAuthError("disabled");
  if (!validToken(input.state) || !validToken(input.browser)) throw new MemberAuthError("invalid_state");
  // Consumption is atomic and bound to this browser and this exact configuration.
  const attempt = await mutate(db => queryFirstRow(db, `DELETE FROM site_oauth_attempts WHERE state_hash=? AND browser_hash=? AND config_signature=? AND expires_at>NOW() RETURNING nonce,code_verifier,return_to`, [hashOAuthValue(input.state), hashOAuthValue(input.browser), oauthConfigSignature(config)]));
  if (!attempt) throw new MemberAuthError("invalid_state");
  if (input.error) throw new MemberAuthError(input.error === "access_denied" ? "access_denied" : "identity");
  if (!input.code || input.code.length > 4096) throw new MemberAuthError("identity");
  const discovery = await providerDiscovery(config.issuer);
  const body = new URLSearchParams({ grant_type: "authorization_code", code: input.code, redirect_uri: oauthCallbackURL(config), code_verifier: toStringValue(attempt.code_verifier) });
  const headers = new Headers({ "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" });
  const methods = discovery.token_endpoint_auth_methods_supported;
  if (!methods || methods.includes("client_secret_basic")) headers.set("Authorization", `Basic ${Buffer.from(`${encodeURIComponent(config.clientId)}:${encodeURIComponent(config.clientSecret)}`).toString("base64")}`);
  else if (methods.includes("client_secret_post")) { body.set("client_id", config.clientId); body.set("client_secret", config.clientSecret); }
  else throw new MemberAuthError("configuration");
  const token = await remoteJSON(discovery.token_endpoint, { method: "POST", headers, body });
  if (typeof token.access_token !== "string" || !token.access_token || token.access_token.length > 4096 || typeof token.id_token !== "string" || typeof token.token_type !== "string" || token.token_type.toLowerCase() !== "bearer") throw new MemberAuthError("identity");
  const scopes = typeof token.scope === "string" ? [...new Set(token.scope.split(/\s+/).filter(Boolean))] : config.scopes;
  if (!scopes.includes("openid") || !scopes.every(scope => config.scopes.includes(scope))) throw new MemberAuthError("identity");
  const jwks = await remoteJSON(discovery.jwks_uri);
  const id = verifyIDToken(token.id_token, { issuer: config.issuer, clientId: config.clientId, nonce: toStringValue(attempt.nonce), accessToken: token.access_token, jwks });
  const userInfo = await remoteJSON(discovery.userinfo_endpoint, { headers: { Authorization: `Bearer ${token.access_token}`, Accept: "application/json" } });
  const fields = identityFields(userInfo, id.sub, scopes, config.issuer);
  // A configuration change while the remote exchange was in flight cancels sign-in.
  if (oauthConfigSignature(validateOAuthSettings(await getOAuthSettings())) !== oauthConfigSignature(config)) throw new MemberAuthError("invalid_state");
  const session = randomToken(), expires = new Date(Date.now() + SESSION_TTL_MS);
  const user = await mutate(async db => {
    // Account linking uses the verified issuer + subject, never a matching email.
    const row = await queryFirstRow(db, `INSERT INTO site_users(issuer,subject,username,nickname,email,avatar_url,upstream_group,upstream_level)
      VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(issuer,subject) DO UPDATE SET username=EXCLUDED.username,nickname=EXCLUDED.nickname,email=EXCLUDED.email,
      avatar_url=EXCLUDED.avatar_url,upstream_group=EXCLUDED.upstream_group,upstream_level=EXCLUDED.upstream_level,last_login_at=NOW(),updated_at=NOW()
      WHERE site_users.status='active' RETURNING *`, [config.issuer, id.sub, fields.username, fields.nickname, fields.email, fields.avatar, fields.upstreamGroup, fields.upstreamLevel]);
    if (!row) throw new MemberAuthError("banned");
    const user = mapSiteUser(row);
    if (input.previousSession) await runStatement(db, "DELETE FROM site_user_sessions WHERE token_hash=?", [hashOAuthValue(input.previousSession)]);
    await runStatement(db, "INSERT INTO site_user_sessions(user_id,token_hash,config_signature,expires_at) VALUES (?,?,?,?)", [user.id, hashOAuthValue(session), oauthConfigSignature(config), expires.toISOString()]);
    await runStatement(db, "DELETE FROM site_user_sessions WHERE id IN (SELECT id FROM site_user_sessions WHERE user_id=? ORDER BY created_at DESC,id DESC OFFSET 20)", [user.id]);
    return user;
  });
  return { user, sessionToken: session, expires, returnTo: safeReturnTo(attempt.return_to) };
}

export async function siteUserFromSession(token: string, settings?: OAuthSettings): Promise<SiteUser | null> {
  if (!validToken(token)) return null;
  let config: OAuthSettings;
  try { config = validateOAuthSettings(settings ?? await getOAuthSettings()); } catch { return null; }
  if (!config.enabled) return null;
  const row = await firstRow(`SELECT u.* FROM site_user_sessions s JOIN site_users u ON u.id=s.user_id
    WHERE s.token_hash=? AND s.config_signature=? AND s.expires_at>NOW() AND u.status='active' AND u.issuer=?`, [hashOAuthValue(token), oauthConfigSignature(config), config.issuer]);
  return row ? mapSiteUser(row) : null;
}
export async function currentSiteUser() {
  const jar = await cookies();
  return siteUserFromSession(jar.get(USER_SESSION_COOKIE)?.value || "");
}
export async function deleteSiteSession(token: string) {
  if (!validToken(token)) return;
  await mutate(db => runStatement(db, "DELETE FROM site_user_sessions WHERE token_hash=?", [hashOAuthValue(token)]));
}

export async function listSiteUsers(keyword = "", status = "", page = 1): Promise<UserWorkspace> {
  page = Number.isSafeInteger(page) && page > 0 && page <= 10000 ? page : 1;
  keyword = keyword.trim().slice(0, 120);
  status = ["active", "banned"].includes(status) ? status : "";
  const where = " WHERE (?='' OR username ILIKE '%'||?||'%' OR nickname ILIKE '%'||?||'%' OR display_name ILIKE '%'||?||'%' OR email ILIKE '%'||?||'%') AND (?='' OR status=?)";
  const params = [keyword, keyword, keyword, keyword, keyword, status, status];
  const [rows, count, stats] = await Promise.all([
    allRows("SELECT * FROM site_users" + where + " ORDER BY id DESC LIMIT 20 OFFSET ?", [...params, (page - 1) * 20]),
    firstRow("SELECT COUNT(*) AS count FROM site_users" + where, params),
    firstRow("SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE status='active') AS active, COUNT(*) FILTER (WHERE status='banned') AS banned FROM site_users"),
  ]);
  const total = toNumber(count?.count);
  return { users: rows.map(mapSiteUser), total, page, pages: Math.max(1, Math.ceil(total / 20)), stats: { total: toNumber(stats?.total), active: toNumber(stats?.active), banned: toNumber(stats?.banned) } };
}

export async function updateSiteUser(id: number, input: unknown, adminId: number) {
  if (!Number.isSafeInteger(id) || id < 1 || !isJsonObject(input)) throw new Error("invalid_user");
  const allowed = ["displayName", "level", "groupName", "status"];
  if (Object.keys(input).some(key => !allowed.includes(key))) throw new Error("invalid_user");
  if ((input.displayName !== undefined && (typeof input.displayName !== "string" || input.displayName.trim().length > 80)) || (input.groupName !== undefined && (typeof input.groupName !== "string" || !input.groupName.trim() || input.groupName.trim().length > 50)) || (input.level !== undefined && (typeof input.level !== "number" || !Number.isInteger(input.level) || input.level < 1 || input.level > 6)) || (input.status !== undefined && !["active", "banned"].includes(String(input.status)))) throw new Error("invalid_user");
  return mutate(async db => {
    const before = await queryFirstRow(db, "SELECT * FROM site_users WHERE id=? FOR UPDATE", [id]);
    if (!before) throw new Error("user_not_found");
    const old = mapSiteUser(before);
    const changed = { displayName: typeof input.displayName === "string" ? input.displayName.trim() : old.displayName, level: typeof input.level === "number" ? input.level : old.level, groupName: typeof input.groupName === "string" ? input.groupName.trim() : old.groupName, status: typeof input.status === "string" ? input.status : old.status };
    const row = await queryFirstRow(db, "UPDATE site_users SET display_name=?,level=?,group_name=?,status=?,updated_at=NOW() WHERE id=? RETURNING *", [changed.displayName, changed.level, changed.groupName, changed.status, id]);
    if (changed.status === "banned") await runStatement(db, "DELETE FROM site_user_sessions WHERE user_id=?", [id]);
    await runStatement(db, "INSERT INTO site_user_audit_logs(user_id,admin_id,action,details) VALUES (?,?,?,?::jsonb)", [id, adminId, "update", JSON.stringify({ before: { displayName: old.displayName, level: old.level, groupName: old.groupName, status: old.status }, after: changed })]);
    return mapSiteUser(row!);
  });
}

export async function deleteSiteUser(id: number, adminId: number) {
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("invalid_user");
  await mutate(async db => {
    const row = await queryFirstRow(db, "SELECT id FROM site_users WHERE id=? FOR UPDATE", [id]);
    if (!row) throw new Error("user_not_found");
    await runStatement(db, "INSERT INTO site_user_audit_logs(user_id,admin_id,action,details) VALUES (?,?,?,?::jsonb)", [id, adminId, "delete", JSON.stringify({ userId: id })]);
    await runStatement(db, "DELETE FROM site_users WHERE id=?", [id]);
  });
}
