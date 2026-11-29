import { createHash, createPublicKey, timingSafeEqual, verify, type JsonWebKey } from "node:crypto";
import { MemberAuthError } from "./member-types";

export type OIDCDiscovery = {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint: string;
  jwks_uri: string;
  token_endpoint_auth_methods_supported?: string[];
  human_verification_config_endpoint?: string;
  human_verification_endpoint?: string;
};
type JsonObject = Record<string, unknown>;
export const isJsonObject = (value: unknown): value is JsonObject => !!value && typeof value === "object" && !Array.isArray(value);

export function safeOAuthURL(raw: string, originOnly = false): string {
  try {
    if (raw.length > 2048 || /[\s\\]/.test(raw)) throw new Error();
    const url = new URL(raw);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname.toLowerCase());
    if ((url.protocol !== "https:" && !(url.protocol === "http:" && local)) || url.username || url.password || url.hash || url.search || (originOnly && url.pathname !== "/")) throw new Error();
    return originOnly ? url.origin : url.href.replace(/\/$/, "");
  } catch { throw new MemberAuthError("configuration"); }
}

export function safeReturnTo(value: unknown, fallback = "/account"): string {
  if (typeof value !== "string" || value.length > 2048 || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(value)) return fallback;
  try {
    const url = new URL(value, "https://return.invalid");
    if (url.origin !== "https://return.invalid" || url.pathname.startsWith("//") || /^\/(?:api|login|install|_next)(?:\/|$)/.test(decodeURIComponent(url.pathname))) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch { return fallback; }
}

export const hashOAuthValue = (raw: string) => createHash("sha256").update(raw).digest("hex");
export const pkceChallenge = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

export async function remoteJSON(url: string, init: RequestInit = {}, fetcher: typeof fetch = fetch, acceptedStatuses: readonly number[] = []): Promise<JsonObject> {
  const signal = init.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000);
  let response: Response;
  try { response = await fetcher(url, { ...init, signal, redirect: "error", cache: "no-store" }); }
  catch { throw new MemberAuthError("unavailable"); }
  if ((!response.ok && !acceptedStatuses.includes(response.status)) || Number(response.headers.get("content-length") || 0) > 128 * 1024 || !response.body) throw new MemberAuthError("unavailable");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 128 * 1024) throw new MemberAuthError("unavailable");
      chunks.push(value);
    }
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!isJsonObject(value)) throw new Error();
    return value;
  } catch { throw new MemberAuthError("unavailable"); }
  finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}

export async function discoverOIDC(issuer: string, fetcher: typeof fetch = fetch, signal?: AbortSignal): Promise<OIDCDiscovery> {
  const canonical = safeOAuthURL(issuer);
  const json = await remoteJSON(`${canonical}/.well-known/openid-configuration`, { signal }, fetcher);
  if (json.issuer !== canonical || !Array.isArray(json.response_types_supported) || !json.response_types_supported.includes("code") || !Array.isArray(json.id_token_signing_alg_values_supported) || !json.id_token_signing_alg_values_supported.includes("RS256")) throw new MemberAuthError("configuration");
  if (!Array.isArray(json.code_challenge_methods_supported) || !json.code_challenge_methods_supported.includes("S256")) throw new MemberAuthError("configuration");
  const result = { issuer: canonical } as OIDCDiscovery;
  for (const field of ["authorization_endpoint", "token_endpoint", "userinfo_endpoint", "jwks_uri"] as const) {
    if (typeof json[field] !== "string") throw new MemberAuthError("configuration");
    const endpoint = safeOAuthURL(json[field]);
    // This connection is to one CMS. Credentials never leave its configured origin.
    if (new URL(endpoint).origin !== new URL(canonical).origin) throw new MemberAuthError("configuration");
    result[field] = endpoint;
  }
  if (Array.isArray(json.token_endpoint_auth_methods_supported) && json.token_endpoint_auth_methods_supported.every(x => typeof x === "string")) result.token_endpoint_auth_methods_supported = json.token_endpoint_auth_methods_supported as string[];
  const configEndpoint = json.human_verification_config_endpoint, verifyEndpoint = json.human_verification_endpoint;
  if (configEndpoint !== undefined || verifyEndpoint !== undefined) {
    if (typeof configEndpoint !== "string" || typeof verifyEndpoint !== "string") throw new MemberAuthError("configuration");
    for (const field of ["human_verification_config_endpoint", "human_verification_endpoint"] as const) {
      const endpoint = safeOAuthURL(json[field] as string);
      if (new URL(endpoint).origin !== new URL(canonical).origin) throw new MemberAuthError("configuration");
      result[field] = endpoint;
    }
  }
  return result;
}

function jwtJSON(part: string): JsonObject {
  if (!/^[A-Za-z0-9_-]+$/.test(part)) throw new MemberAuthError("identity");
  try {
    const value: unknown = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
    if (!isJsonObject(value)) throw new Error();
    return value;
  } catch { throw new MemberAuthError("identity"); }
}

export function verifyIDToken(token: string, options: { issuer: string; clientId: string; nonce: string; accessToken: string; jwks: JsonObject; now?: number }): JsonObject & { sub: string } {
  if (typeof token !== "string" || token.length > 16384) throw new MemberAuthError("identity");
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[2] || !/^[A-Za-z0-9_-]+$/.test(parts[2])) throw new MemberAuthError("identity");
  const header = jwtJSON(parts[0]), payload = jwtJSON(parts[1]);
  if (header.alg !== "RS256" || typeof header.kid !== "string" || header.kid.length > 128 || header.crit || header.jku || header.jwk || header.x5u || !Array.isArray(options.jwks.keys)) throw new MemberAuthError("identity");
  const matches = options.jwks.keys.filter((key: unknown) => isJsonObject(key) && key.kid === header.kid && key.kty === "RSA" && (!key.use || key.use === "sig") && (!key.alg || key.alg === "RS256") && (!key.key_ops || (Array.isArray(key.key_ops) && key.key_ops.includes("verify"))));
  if (matches.length !== 1) throw new MemberAuthError("identity");
  try {
    const key = createPublicKey({ key: matches[0] as JsonWebKey, format: "jwk" });
    const bits = key.asymmetricKeyDetails?.modulusLength || 0;
    if (bits < 2048 || bits > 8192 || !verify("RSA-SHA256", Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2], "base64url"))) throw new Error();
  } catch { throw new MemberAuthError("identity"); }
  const now = options.now ?? Math.floor(Date.now() / 1000);
  const aud = payload.aud;
  const validAudience = aud === options.clientId || (Array.isArray(aud) && aud.every(x => typeof x === "string") && aud.includes(options.clientId) && (aud.length === 1 || payload.azp === options.clientId));
  if (payload.iss !== options.issuer || !validAudience || (payload.azp !== undefined && payload.azp !== options.clientId) || payload.nonce !== options.nonce || typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 255 || /[\u0000-\u001f\u007f]/.test(payload.sub) || typeof payload.exp !== "number" || !Number.isFinite(payload.exp) || payload.exp <= now - 30 || typeof payload.iat !== "number" || !Number.isFinite(payload.iat) || payload.iat > now + 60 || payload.exp <= payload.iat || (payload.nbf !== undefined && (typeof payload.nbf !== "number" || payload.nbf > now + 60))) throw new MemberAuthError("identity");
  if (payload.at_hash !== undefined) {
    const actual = createHash("sha256").update(options.accessToken).digest().subarray(0, 16).toString("base64url");
    if (typeof payload.at_hash !== "string" || payload.at_hash.length !== actual.length || !timingSafeEqual(Buffer.from(payload.at_hash), Buffer.from(actual))) throw new MemberAuthError("identity");
  }
  return payload as JsonObject & { sub: string };
}

export function identityFields(userInfo: JsonObject, subject: string, scopes: string[], issuer: string) {
  if (userInfo.sub !== subject) throw new MemberAuthError("identity");
  const field = (key: string, limit: number) => typeof userInfo[key] === "string" ? (userInfo[key] as string).replace(/[\u0000-\u001f\u007f]/g, "").slice(0, limit) : "";
  const profile = scopes.includes("profile"), groups = scopes.includes("groups"), email = scopes.includes("email");
  let avatar: string | null = null;
  if (profile && typeof userInfo.picture === "string" && userInfo.picture.length <= 2048) {
    try {
      const candidate = new URL(userInfo.picture, issuer);
      if (candidate.protocol === "https:" || (candidate.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(candidate.hostname))) {
        if (!candidate.username && !candidate.password) avatar = candidate.href;
      }
    } catch { /* Missing or invalid optional avatars are omitted. */ }
  }
  const level = userInfo.developer_level;
  return {
    username: profile ? field("preferred_username", 80) || `user-${subject.slice(0, 8)}` : `user-${subject.slice(0, 8)}`,
    nickname: profile ? field("nickname", 80) || field("name", 80) : "",
    email: email ? field("email", 254) || null : null,
    avatar,
    upstreamGroup: groups ? field("group_name", 80) || field("group_code", 80) || null : null,
    upstreamLevel: scopes.includes("level") && typeof level === "number" && Number.isInteger(level) && level >= 0 && level <= 6 ? level : null,
  };
}
