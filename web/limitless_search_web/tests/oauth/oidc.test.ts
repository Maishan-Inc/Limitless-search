import test from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { discoverOIDC, identityFields, pkceChallenge, remoteJSON, safeOAuthURL, safeReturnTo, verifyIDToken } from "../../src/lib/oauth-oidc";
import { MemberAuthError } from "../../src/lib/member-types";
import { mangaAdminSameOrigin } from "../../src/lib/manga/admin-origin";

const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...keys.publicKey.export({ format: "jwk" }), kid: "fixture", use: "sig", alg: "RS256" };
const options = { issuer: "https://identity.example.org", clientId: "client-one", nonce: "nonce-one", accessToken: "access-one", jwks: { keys: [jwk] }, now: 1000 };
const baseClaims = { iss: options.issuer, sub: "subject-one", aud: options.clientId, nonce: options.nonce, iat: 950, exp: 1300, at_hash: createHash("sha256").update(options.accessToken).digest().subarray(0, 16).toString("base64url") };
function jwt(claims: Record<string, unknown>, header: Record<string, unknown> = { alg: "RS256", kid: "fixture" }) {
  const message = `${Buffer.from(JSON.stringify(header)).toString("base64url")}.${Buffer.from(JSON.stringify(claims)).toString("base64url")}`;
  return `${message}.${sign("RSA-SHA256", Buffer.from(message), keys.privateKey).toString("base64url")}`;
}
const authError = (code: string) => (error: unknown) => error instanceof MemberAuthError && error.code === code;

test("OIDC validates signed issuer, audience, nonce, expiry and access-token binding", () => {
  assert.equal(verifyIDToken(jwt(baseClaims), options).sub, "subject-one");
  assert.equal(verifyIDToken(jwt({ ...baseClaims, aud: ["other", options.clientId], azp: options.clientId }), options).sub, "subject-one");
  const mutations = [{ iss: "https://attacker.example.org" }, { aud: "other" }, { aud: [options.clientId, "other"] }, { azp: "other" }, { nonce: "wrong" }, { exp: 900 }, { iat: 2000 }, { nbf: 2000 }, { exp: "1300" }, { sub: "" }, { sub: "bad\u0000subject" }, { at_hash: "wrong" }];
  for (const changed of mutations) assert.throws(() => verifyIDToken(jwt({ ...baseClaims, ...changed }), options), authError("identity"));
  for (const changed of [{ alg: "none" }, { alg: "HS256" }, { kid: "other" }, { jku: "https://attacker.example.org/keys" }, { jwk }, { crit: ["custom"] }]) assert.throws(() => verifyIDToken(jwt(baseClaims, { alg: "RS256", kid: "fixture", ...changed }), options), authError("identity"));
  const token = jwt(baseClaims);
  assert.throws(() => verifyIDToken(`${token.slice(0, -10)}abcdefghij`, options), authError("identity"));
  assert.throws(() => verifyIDToken(token, { ...options, jwks: { keys: [jwk, jwk] } }), authError("identity"));
  assert.throws(() => verifyIDToken("x.y.z", options), authError("identity"));
});

test("Identity fields enforce the approved scopes and verified UserInfo subject", () => {
  const user = { sub: "stable-id", preferred_username: "alice", nickname: "Alice", email: "alice@example.org", group_name: "admin", developer_level: 5, picture: "https://identity.example.org/avatar.png", role: "super_admin" };
  const full = identityFields(user, "stable-id", ["openid", "profile", "email", "groups", "level"], options.issuer);
  assert.equal(full.username, "alice"); assert.equal(full.email, "alice@example.org"); assert.equal(full.upstreamLevel, 5);
  const restricted = identityFields(user, "stable-id", ["openid"], options.issuer);
  assert.equal(restricted.email, null); assert.equal(restricted.avatar, null); assert.equal(restricted.upstreamGroup, null); assert.equal(restricted.upstreamLevel, null); assert.equal(restricted.nickname, "");
  assert.ok(!("role" in full));
  assert.throws(() => identityFields(user, "different-subject", ["openid"], options.issuer), authError("identity"));
  assert.equal(identityFields({ ...user, picture: "javascript:alert(1)" }, "stable-id", ["profile"], options.issuer).avatar, null);
  assert.equal(identityFields({ ...user, picture: "/avatar.png", preferred_username: "alice\u0000" }, "stable-id", ["profile"], options.issuer).username, "alice");
});

test("Redirects and provider origins reject external, encoded and normalized unsafe returns", () => {
  assert.equal(safeOAuthURL("https://identity.example.org/"), options.issuer);
  assert.equal(safeOAuthURL("http://127.0.0.1:3100", true), "http://127.0.0.1:3100");
  for (const value of ["http://public.example.org", "https://user:password@identity.example.org", "https://identity.example.org?key=1", "https://identity.example.org#fragment", "https://identity.example.org\\evil", "javascript:alert(1)"]) assert.throws(() => safeOAuthURL(value), authError("configuration"));
  for (const value of ["https://attacker.example.org", "//attacker.example.org", "/\\attacker.example.org", "/api/auth/oauth/start", "/x/../api/auth/oauth/start", "/x/%2e%2e/login", "/%61pi/auth/oauth/start", "/install", "/_next/static", "\u0000", "/account%zz"]) assert.equal(safeReturnTo(value), "/account");
  assert.equal(safeReturnTo("/rankings?month=10#daily"), "/rankings?month=10#daily");
  assert.equal(pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
});

test("Discovery keeps all endpoints on the configured origin and requires PKCE S256", async () => {
  const document = { issuer: options.issuer, authorization_endpoint: `${options.issuer}/api/oauth/authorize`, token_endpoint: `${options.issuer}/api/oauth/token`, userinfo_endpoint: `${options.issuer}/api/oauth/userinfo`, jwks_uri: `${options.issuer}/api/oauth/jwks`, response_types_supported: ["code"], id_token_signing_alg_values_supported: ["RS256"], code_challenge_methods_supported: ["S256"] };
  const fetcher = (value: unknown) => (async () => Response.json(value)) as unknown as typeof fetch;
  assert.equal((await discoverOIDC(options.issuer, fetcher(document))).token_endpoint, document.token_endpoint);
  const verification = { human_verification_config_endpoint: `${options.issuer}/api/oauth/human-verification/config`, human_verification_endpoint: `${options.issuer}/api/oauth/human-verification` };
  assert.equal((await discoverOIDC(options.issuer, fetcher({ ...document, ...verification }))).human_verification_endpoint, verification.human_verification_endpoint);
  for (const changed of [
    { human_verification_config_endpoint: verification.human_verification_config_endpoint },
    { ...verification, human_verification_endpoint: "https://attacker.example.org/verify" },
    { ...verification, human_verification_config_endpoint: "https://user:password@identity.example.org/config" },
    { ...verification, human_verification_endpoint: `${verification.human_verification_endpoint}?secret=leak` },
    { ...verification, human_verification_config_endpoint: `${verification.human_verification_config_endpoint}#fragment` },
  ]) await assert.rejects(discoverOIDC(options.issuer, fetcher({ ...document, ...changed })), authError("configuration"));
  for (const changed of [{ issuer: "https://attacker.example.org" }, { token_endpoint: "https://attacker.example.org/token" }, { code_challenge_methods_supported: ["plain"] }, { id_token_signing_alg_values_supported: ["HS256"] }, { userinfo_endpoint: "http://public.example.org/user" }]) await assert.rejects(discoverOIDC(options.issuer, fetcher({ ...document, ...changed })), authError("configuration"));
});

test("Remote JSON is bounded and never follows a credential-bearing redirect", async () => {
  let requested: RequestInit | undefined;
  await remoteJSON("https://identity.example.org/token", { headers: { Authorization: "Bearer fixture" } }, (async (_url, init) => { requested = init; return Response.json({ ok: true }); }) as typeof fetch);
  assert.equal(requested?.redirect, "error"); assert.equal(requested?.cache, "no-store");
  await assert.rejects(remoteJSON(options.issuer, {}, (async () => new Response("x".repeat(128 * 1024 + 1))) as typeof fetch), authError("unavailable"));
  await assert.rejects(remoteJSON(options.issuer, {}, (async () => Response.json([])) as typeof fetch), authError("unavailable"));
  await assert.rejects(remoteJSON(options.issuer, {}, (async () => new Response("", { status: 302 })) as typeof fetch), authError("unavailable"));
  assert.deepEqual(await remoteJSON(options.issuer, {}, (async () => Response.json({ ok: false }, { status: 400 })) as typeof fetch, [400]), { ok: false });
  await assert.rejects(remoteJSON(options.issuer, {}, (async () => Response.json({ ok: false }, { status: 400 })) as typeof fetch), authError("unavailable"));
});

test("Administrator mutations require the browser origin and reject cross-site requests", () => {
  assert.equal(mangaAdminSameOrigin(new Request("https://internal.invalid/api/admin/users", { headers: { host: "search.example.org", origin: "https://search.example.org" } })), true);
  const cases: Record<string, string>[] = [{ host: "search.example.org", origin: "https://attacker.example.org" }, { host: "search.example.org" }, { host: "search.example.org", origin: "https://search.example.org", "Sec-Fetch-Site": "cross-site" }];
  for (const headers of cases) assert.equal(mangaAdminSameOrigin(new Request("https://internal.invalid/api/admin/users", { headers })), false);
});
