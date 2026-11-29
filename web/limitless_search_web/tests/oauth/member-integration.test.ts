import test from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { createServer } from "node:http";
import { Pool } from "pg";
import { closeDatabase, ensureSchema, firstRow, mutate, runStatement } from "../../src/lib/admin-db";
import { beginOAuthLogin, completeOAuthLogin, deleteSiteUser, getOAuthLoginCaptcha, listSiteUsers, siteUserFromSession, updateSiteUser } from "../../src/lib/member-service";
import { getOAuthSettings, oauthConfigSignature, saveOAuthSettings } from "../../src/lib/oauth-settings";
import { MemberAuthError, type OAuthSettings } from "../../src/lib/member-types";
import { hashOAuthValue, pkceChallenge } from "../../src/lib/oauth-oidc";
import { NextRequest } from "next/server";
import { GET as loginConfigRoute } from "../../src/app/api/auth/captcha/config/route";
import { GET as loginStartGet, POST as loginStartPost } from "../../src/app/api/auth/oauth/start/route";

const controlURL = process.env.OAUTH_TEST_DATABASE_URL || process.env.LOGS_V2_TEST_DATABASE_URL;
const authError = (code: string) => (error: unknown) => error instanceof MemberAuthError && error.code === code;
const token = () => randomBytes(32).toString("base64url");

test("PostgreSQL upgrades, browser-bound login, local user administration and revocation", { skip: !controlURL, timeout: 90000 }, async t => {
  const url = new URL(controlURL!);
  assert.equal(url.pathname, "/logs_v2_test_control", "Integration tests require a disposable control database");
  const control = new Pool({ connectionString: url.href });
  const name = `limitless_oauth_test_${randomBytes(12).toString("hex")}`;
  await control.query(`CREATE DATABASE ${name}`);
  url.pathname = `/${name}`;
  process.env.DATABASE_URL = url.href;
  const seed = new Pool({ connectionString: url.href });
  const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const publicKey = { ...pair.publicKey.export({ format: "jwk" }), alg: "RS256", use: "sig", kid: "integration-key" };
  let issuer = "";
  type Code = { nonce: string; challenge: string; scopes: string[]; subject: string; invalidNonce?: boolean };
  const codes = new Map<string, Code>();
  const identities = new Map<string, { subject: string; scopes: string[] }>();
  let tokenGate: { received: () => void; wait: Promise<void> } | null = null;
  let captchaGate: { received: () => void; wait: Promise<void> } | null = null;
  let captchaPolicy: "off" | "turnstile" | "incomplete" | "unavailable" = "off";
  let configRequests = 0, proofRequests = 0;
  const validProofs = new Set<string>();
  const proof = () => { const value = `captcha-${token()}`; validProofs.add(value); return value; };
  let lastProof: { token: string; locale: string; session: string; visitor: string; auth: string } | null = null;
  const captchaSession = "01941f79-1644-4d63-bb42-5143b034e661";
  const server = createServer(async (request, response) => {
    response.setHeader("Content-Type", "application/json");
    const json = (value: unknown, status = 200) => { response.statusCode = status; response.end(JSON.stringify(value)); };
    try {
      if (request.url === "/.well-known/openid-configuration") return json({ issuer, authorization_endpoint: `${issuer}/authorize`, token_endpoint: `${issuer}/token`, userinfo_endpoint: `${issuer}/userinfo`, jwks_uri: `${issuer}/jwks`, response_types_supported: ["code"], id_token_signing_alg_values_supported: ["RS256"], code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["client_secret_basic"], human_verification_config_endpoint: `${issuer}/captcha/config`, human_verification_endpoint: `${issuer}/captcha/verify` });
      if (request.url?.startsWith("/captcha/config?")) {
        configRequests++;
        const params = new URL(request.url, issuer).searchParams;
        if (params.get("client_id") !== "mx_fixture" || params.get("redirect_uri") !== "http://127.0.0.1:3179/api/auth/oauth/callback") return json({ error: "invalid_client" }, 400);
        if (captchaPolicy === "unavailable") return json({ ok: false }, 503);
        const action = captchaPolicy === "off" ? { enabled: false, provider: "off" } : { enabled: true, provider: "turnstile", site_key: captchaPolicy === "incomplete" ? "" : "public-fixture-site" };
        return json({ actions: { oauth_login: action }, locale: params.get("locale"), session_id: captchaSession });
      }
      if (request.url === "/captcha/verify") {
        proofRequests++;
        let raw = ""; for await (const chunk of request) raw += chunk;
        const params = new URLSearchParams(raw);
        if (request.headers.authorization !== `Basic ${Buffer.from("mx_fixture:test-secret").toString("base64")}` || params.get("redirect_uri") !== "http://127.0.0.1:3179/api/auth/oauth/callback") return json({ error: "invalid_client" }, 401);
        const value = String(request.headers["x-captcha-token"] || "");
        lastProof = { token: value, locale: String(request.headers["x-mx-locale"] || ""), session: String(request.headers["x-captcha-session-id"] || ""), visitor: params.get("remote_ip") || "", auth: request.headers.authorization || "" };
        const accepted = validProofs.delete(value);
        if (captchaGate) { const gate = captchaGate; captchaGate = null; gate.received(); await gate.wait; }
        return json({ ok: accepted, required: captchaPolicy !== "off" }, accepted ? 200 : 400);
      }
      if (request.url === "/jwks") return json({ keys: [publicKey] });
      if (request.url === "/token") {
        let raw = ""; for await (const chunk of request) raw += chunk;
        const params = new URLSearchParams(raw);
        const code = codes.get(params.get("code") || "");
        if (!code || request.headers.authorization !== `Basic ${Buffer.from("mx_fixture:test-secret").toString("base64")}` || params.get("redirect_uri") !== "http://127.0.0.1:3179/api/auth/oauth/callback" || pkceChallenge(params.get("code_verifier") || "") !== code.challenge) return json({ error: "invalid_grant" }, 400);
        codes.delete(params.get("code")!);
        if (tokenGate) { const gate = tokenGate; tokenGate = null; gate.received(); await gate.wait; }
        const accessToken = token(); identities.set(accessToken, { subject: code.subject, scopes: code.scopes });
        const now = Math.floor(Date.now() / 1000);
        const payload = { iss: issuer, sub: code.subject, aud: "mx_fixture", iat: now, exp: now + 300, nonce: code.invalidNonce ? "wrong-nonce" : code.nonce, at_hash: createHash("sha256").update(accessToken).digest().subarray(0, 16).toString("base64url") };
        const signingInput = `${Buffer.from(JSON.stringify({ alg: "RS256", kid: publicKey.kid })).toString("base64url")}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}`;
        return json({ access_token: accessToken, token_type: "Bearer", scope: code.scopes.join(" "), id_token: `${signingInput}.${sign("RSA-SHA256", Buffer.from(signingInput), pair.privateKey).toString("base64url")}` });
      }
      if (request.url === "/userinfo") {
        const user = identities.get(request.headers.authorization?.replace(/^Bearer /, "") || "");
        if (!user) return json({ error: "invalid_token" }, 401);
        // Deliberately include extra fields: the RP must independently filter scopes.
        return json({ sub: user.subject, preferred_username: "provider-user", nickname: "Provider nickname", email: "shared@example.org", picture: `${issuer}/avatar.png`, group_name: "super_admin", developer_level: 5, role: "super_admin" });
      }
      json({ error: "not_found" }, 404);
    } catch { json({ error: "fixture_failure" }, 500); }
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address(); assert.ok(address && typeof address !== "string"); issuer = `http://127.0.0.1:${address.port}`;
  const config: OAuthSettings = { enabled: true, providerName: "FREEANIME.ORG", issuer, siteUrl: "http://127.0.0.1:3179", clientId: "mx_fixture", clientSecret: "test-secret", scopes: ["openid", "profile", "email", "groups", "level"] };
  const start = async (scopes = config.scopes, subject = "stable-subject", invalidNonce = false) => {
    const result = await beginOAuthLogin(config, "", "/rankings?month=10", "integration-ip");
    const params = new URL(result.authorizationUrl).searchParams;
    const code = token(); codes.set(code, { nonce: params.get("nonce")!, challenge: params.get("code_challenge")!, scopes, subject, invalidNonce });
    return { state: params.get("state")!, browser: result.browserToken, code };
  };
  try {
    await seed.query(`
      CREATE TABLE admin_users(id BIGSERIAL PRIMARY KEY,email TEXT NOT NULL UNIQUE,password_hash TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL,updated_at TIMESTAMPTZ NOT NULL,last_login_at TIMESTAMPTZ);
      CREATE TABLE install_state(id INTEGER PRIMARY KEY DEFAULT 1 CHECK(id=1),license_accepted_at TIMESTAMPTZ,installed_at TIMESTAMPTZ,schema_version INTEGER NOT NULL DEFAULT 1,admin_path TEXT,updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
      CREATE TABLE app_settings(key TEXT PRIMARY KEY,value_json JSONB NOT NULL,is_secret BOOLEAN NOT NULL DEFAULT FALSE,category TEXT NOT NULL,updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_by_admin_id BIGINT REFERENCES admin_users(id) ON DELETE SET NULL);
      INSERT INTO admin_users(email,password_hash,created_at,updated_at) VALUES('existing-admin@example.org','keep-password',NOW(),NOW());
      INSERT INTO install_state(id,license_accepted_at,installed_at,schema_version,admin_path) VALUES(1,'2026-11-01','2026-11-01',1,'/custom/control');
      INSERT INTO app_settings(key,value_json,category) VALUES('site.title','"Keep customized title"','site');
    `);
    await ensureSchema();
    await t.test("Additive migration preserves installation, administrators and customized settings", async () => {
      const state = await firstRow("SELECT * FROM install_state"); assert.equal(state?.schema_version, 2); assert.equal(state?.admin_path, "/custom/control");
      assert.equal((await firstRow("SELECT password_hash FROM admin_users"))?.password_hash, "keep-password");
      assert.equal((await firstRow("SELECT value_json FROM app_settings WHERE key='site.title'"))?.value_json, "Keep customized title");
      assert.equal((await firstRow("SELECT COUNT(*)::integer AS total FROM site_schema_migrations WHERE version=2"))?.total, 1);
      const saved = await saveOAuthSettings(config, 1); assert.equal(saved.settings.clientSecret, ""); assert.equal(saved.secretConfigured, true);
      const audits = await firstRow("SELECT value_preview FROM setting_audit_logs WHERE setting_key='oauth.client_secret'"); assert.equal(audits?.value_preview, "[secret]");
    });
    const attempts = async () => Number((await firstRow("SELECT COUNT(*)::integer AS total FROM site_oauth_attempts"))?.total);
    const routeRequest = (body: unknown, origin = config.siteUrl, signal?: AbortSignal) => new NextRequest(`${config.siteUrl}/api/auth/oauth/start?lang=ja&returnTo=%2Faccount`, { method: "POST", headers: { host: "127.0.0.1:3179", origin, "Content-Type": "application/json", "X-Real-IP": "198.51.100.9" }, body: JSON.stringify(body), signal });
    await t.test("Shortcut CAPTCHA uses fresh provider policy and rejects missing, invalid and replayed proofs before creating state", async () => {
      assert.equal((await getOAuthLoginCaptcha(config, "ja", "captcha-config-ip")).enabled, false);
      captchaPolicy = "turnstile";
      const settings = await getOAuthLoginCaptcha(config, "ja", "captcha-config-ip");
      assert.equal(settings.enabled, true); assert.equal(settings.siteKey, "public-fixture-site"); assert.equal(settings.sessionId, captchaSession); assert.equal(settings.locale, "ja");
      assert.ok(!JSON.stringify(settings).includes(config.clientSecret));
      const before = await attempts();
      await assert.rejects(beginOAuthLogin(config, "", "/account", "198.51.100.8", "ja"), authError("captcha_required"));
      await assert.rejects(beginOAuthLogin(config, "", "/account", "198.51.100.8", "ja", "invalid-proof", captchaSession), authError("captcha_failed"));
      assert.equal(await attempts(), before);
      const acceptedProof = proof();
      const result = await beginOAuthLogin(config, "", "/account", "198.51.100.8", "ja", acceptedProof, captchaSession);
      assert.equal(await attempts(), before + 1);
      const authorization = new URL(result.authorizationUrl);
      assert.equal(authorization.searchParams.get("ui_locales"), "ja"); assert.equal(authorization.searchParams.get("code_challenge_method"), "S256");
      assert.ok(!result.authorizationUrl.includes(acceptedProof)); assert.ok(!result.authorizationUrl.includes(config.clientSecret));
      assert.equal(lastProof?.token, acceptedProof); assert.equal(lastProof?.locale, "ja"); assert.equal(lastProof?.session, captchaSession); assert.equal(lastProof?.visitor, "198.51.100.8");
      await assert.rejects(beginOAuthLogin(config, "", "/account", "198.51.100.8", "ja", acceptedProof, captchaSession), authError("captcha_failed"));
      assert.equal(await attempts(), before + 1);
      await mutate(db => runStatement(db, "DELETE FROM site_oauth_attempts"));
      captchaPolicy = "off";
    });
    await t.test("Login routes reject GET bypass and cross-site POST and send proof only through the server", async () => {
      captchaPolicy = "turnstile";
      const before = await attempts();
      const publicConfig = await loginConfigRoute(new NextRequest(`${config.siteUrl}/api/auth/captcha/config?lang=ja`, { headers: { "X-Real-IP": "198.51.100.9" } }));
      assert.equal(publicConfig.status, 200); assert.ok(publicConfig.headers.get("Cache-Control")?.includes("no-store"));
      assert.ok(!(await publicConfig.text()).includes(config.clientSecret));
      const get = await loginStartGet(new NextRequest(`${config.siteUrl}/api/auth/oauth/start`, { headers: { "X-Real-IP": "198.51.100.9" } }));
      assert.equal(get.status, 302); assert.equal(get.headers.get("Location"), "/login?error=captcha_required"); assert.equal(get.headers.get("Set-Cookie"), null);
      const requests = proofRequests;
      const crossSite = await loginStartPost(routeRequest({ captchaToken: proof() }, "https://attacker.example.org"));
      assert.equal(crossSite.status, 403); assert.equal(proofRequests, requests);
      const invalid = await loginStartPost(routeRequest({ captchaToken: "rejected-proof" }));
      assert.equal(invalid.status, 400); assert.equal((await invalid.json()).error, "captcha_failed");
      const oversized = await loginStartPost(routeRequest({ captchaToken: "x".repeat(16385) }));
      assert.equal(oversized.status, 400);
      assert.equal(await attempts(), before);
      const accepted = await loginStartPost(routeRequest({ captchaToken: proof(), sessionId: captchaSession }));
      assert.equal(accepted.status, 200); assert.ok(accepted.headers.get("Set-Cookie")?.includes("HttpOnly")); assert.ok(accepted.headers.get("Set-Cookie")?.includes("Path=/api/auth/oauth"));
      const body = await accepted.json(); assert.deepEqual(Object.keys(body), ["authorizationUrl"]); assert.ok(!JSON.stringify(body).includes(config.clientSecret));
      assert.equal(new URL(body.authorizationUrl).searchParams.get("ui_locales"), "ja");
      assert.equal(await attempts(), before + 1);
      await mutate(db => runStatement(db, "DELETE FROM site_oauth_attempts"));
      captchaPolicy = "off";
    });
    await t.test("Unavailable and incomplete CAPTCHA configuration cannot silently disable verification", async () => {
      const before = await attempts();
      for (const policy of ["incomplete", "unavailable"] as const) {
        captchaPolicy = policy;
        await assert.rejects(getOAuthLoginCaptcha(config, "zh", "configuration-test-ip"), authError("captcha_unavailable"));
        await assert.rejects(beginOAuthLogin(config, "", "/account", "configuration-test-ip", "zh", proof()), authError("captcha_unavailable"));
      }
      assert.equal(await attempts(), before);
      captchaPolicy = "off";
    });
    await t.test("Cancelling the verification request prevents pending login-state creation", async () => {
      captchaPolicy = "turnstile";
      let received!: () => void, release!: () => void;
      const reached = new Promise<void>(resolve => { received = resolve; });
      captchaGate = { received, wait: new Promise<void>(resolve => { release = resolve; }) };
      const before = await attempts(), controller = new AbortController();
      const pending = loginStartPost(routeRequest({ captchaToken: proof(), sessionId: captchaSession }, config.siteUrl, controller.signal));
      await reached;
      controller.abort();
      release();
      const response = await pending;
      assert.equal(response.status, 400); assert.equal((await response.json()).error, "invalid_state"); assert.equal(await attempts(), before);
      captchaPolicy = "off";
    });
    await t.test("Changing integration settings during verification cancels state creation", async () => {
      captchaPolicy = "turnstile";
      let received!: () => void, release!: () => void;
      const reached = new Promise<void>(resolve => { received = resolve; });
      captchaGate = { received, wait: new Promise<void>(resolve => { release = resolve; }) };
      const pending = beginOAuthLogin(config, "", "/account", "198.51.100.12", "zh", proof());
      await reached;
      await saveOAuthSettings({ clientId: "changed-during-verification" }, 1);
      release();
      await assert.rejects(pending, authError("invalid_state")); assert.equal(await attempts(), 0);
      await saveOAuthSettings(config, 1);
      captchaPolicy = "off";
    });
    await t.test("Public verification configuration is throttled per visitor before contacting the provider", async () => {
      const before = configRequests;
      for (let i = 0; i < 60; i++) await getOAuthLoginCaptcha(config, "zh", "configuration-rate-ip");
      assert.equal(configRequests, before + 60);
      await assert.rejects(getOAuthLoginCaptcha(config, "zh", "configuration-rate-ip"), authError("rate_limited"));
      assert.equal(configRequests, before + 60);
    });
    await t.test("State is single-use, browser-bound and tied to the exact integration configuration", async () => {
      const attempt = await start();
      await assert.rejects(completeOAuthLogin(config, { ...attempt, browser: token() }), authError("invalid_state"));
      await assert.rejects(completeOAuthLogin({ ...config, clientId: "other-client" }, attempt), authError("invalid_state"));
      const accepted = await completeOAuthLogin(config, attempt);
      assert.equal(accepted.returnTo, "/rankings?month=10"); assert.equal(accepted.user.level, 1); assert.equal(accepted.user.groupName, "普通会员"); assert.equal(accepted.user.upstreamLevel, 5);
      assert.equal((await firstRow("SELECT COUNT(*)::integer AS total FROM admin_users"))?.total, 1, "upstream admin claims must not create local administrators");
      const sessions = await firstRow("SELECT token_hash FROM site_user_sessions WHERE user_id=?", [accepted.user.id]); assert.equal(sessions?.token_hash, hashOAuthValue(accepted.sessionToken)); assert.notEqual(sessions?.token_hash, accepted.sessionToken);
      await assert.rejects(completeOAuthLogin(config, attempt), authError("invalid_state"));
    });
    await t.test("Cancellation and bad nonce never create an account or a session", async () => {
      const denied = await start(["openid"], "denied-subject");
      await assert.rejects(completeOAuthLogin(config, { ...denied, error: "access_denied" }), authError("access_denied"));
      await assert.rejects(completeOAuthLogin(config, denied), authError("invalid_state"));
      await assert.rejects(completeOAuthLogin(config, await start(["openid"], "bad-nonce-subject", true)), authError("identity"));
      assert.equal((await firstRow("SELECT COUNT(*)::integer AS total FROM site_users"))?.total, 1);
      const expired = await start();
      await mutate(db => runStatement(db, "UPDATE site_oauth_attempts SET expires_at=NOW()-INTERVAL '1 second' WHERE state_hash=?", [hashOAuthValue(expired.state)]));
      await assert.rejects(completeOAuthLogin(config, expired), authError("invalid_state"));
    });
    let primaryId = 0;
    await t.test("Local levels persist and declining scopes clears previously shared provider fields", async () => {
      const first = await completeOAuthLogin(config, await start()); primaryId = first.user.id;
      await updateSiteUser(primaryId, { level: 5, groupName: "VIP", displayName: "Local nickname" }, 1);
      const next = await completeOAuthLogin(config, { ...await start(["openid"]), previousSession: first.sessionToken });
      assert.equal(next.user.id, primaryId); assert.equal(next.user.level, 5); assert.equal(next.user.groupName, "VIP"); assert.equal(next.user.displayName, "Local nickname");
      assert.equal(next.user.nickname, ""); assert.equal(next.user.email, null); assert.equal(next.user.avatar, null); assert.equal(next.user.upstreamGroup, null); assert.equal(next.user.upstreamLevel, null);
      assert.equal(await siteUserFromSession(first.sessionToken, config), null);
      assert.equal((await siteUserFromSession(next.sessionToken, config))?.level, 5);
      const reshared = await completeOAuthLogin(config, await start());
      const other = await completeOAuthLogin(config, await start(config.scopes, "other-subject"));
      assert.notEqual(other.user.id, primaryId); assert.equal(other.user.level, 1);
      assert.equal(other.user.email, reshared.user.email);
      assert.equal((await firstRow("SELECT COUNT(*)::integer AS total FROM site_users"))?.total, 2, "matching emails must not link different identities");
    });
    await t.test("User updates are validated, audited and bans immediately revoke login sessions", async () => {
      for (const values of [{ level: 0 }, { level: 7 }, { level: 2.5 }, { role: "super_admin" }, { groupName: "" }, { upstreamLevel: 6 }]) await assert.rejects(updateSiteUser(primaryId, values, 1), /invalid_user/);
      const signedIn = await completeOAuthLogin(config, await start());
      await updateSiteUser(primaryId, { status: "banned" }, 1);
      assert.equal(await siteUserFromSession(signedIn.sessionToken, config), null);
      await assert.rejects(completeOAuthLogin(config, await start()), authError("banned"));
      const workspace = await listSiteUsers("Local nickname", "banned"); assert.equal(workspace.total, 1); assert.equal(workspace.stats.banned, 1);
      const audit = await firstRow("SELECT details FROM site_user_audit_logs WHERE user_id=? ORDER BY id DESC LIMIT 1", [primaryId]); assert.equal((audit?.details as { after: { status: string } }).after.status, "banned");
      await updateSiteUser(primaryId, { status: "active" }, 1);
    });
    await t.test("A configuration change during a token exchange cancels sign-in before session creation", async () => {
      let received!: () => void, release!: () => void;
      const reached = new Promise<void>(resolve => { received = resolve; });
      tokenGate = { received, wait: new Promise<void>(resolve => { release = resolve; }) };
      const attempt = await start(config.scopes, "in-flight-subject");
      const result = completeOAuthLogin(config, attempt);
      await reached;
      await saveOAuthSettings({ clientId: "changed-client" }, 1);
      release();
      await assert.rejects(result, authError("invalid_state"));
      assert.equal(await firstRow("SELECT id FROM site_users WHERE subject='in-flight-subject'"), null);
      assert.equal((await firstRow("SELECT COUNT(*)::integer AS total FROM site_user_sessions"))?.total, 0);
      await saveOAuthSettings(config, 1);
    });
    await t.test("Deleting a local account removes sessions and retains an administrator audit record", async () => {
      const current = await completeOAuthLogin(config, await start());
      await deleteSiteUser(primaryId, 1);
      assert.equal(await siteUserFromSession(current.sessionToken, config), null);
      const audit = await firstRow("SELECT user_id,details FROM site_user_audit_logs WHERE action='delete' ORDER BY id DESC LIMIT 1"); assert.equal(audit?.user_id, null); assert.equal((audit?.details as { userId: number }).userId, primaryId);
      await assert.rejects(updateSiteUser(primaryId, { level: 1 }, 1), /user_not_found/);
    });
    await t.test("Login throttles, expired data cleanup and configuration revocation", async () => {
      for (let i = 0; i < 30; i++) await beginOAuthLogin(config, "", "/account", "rate-limit-ip");
      await assert.rejects(beginOAuthLogin(config, "", "/account", "rate-limit-ip"), authError("rate_limited"));
      await mutate(db => runStatement(db, "UPDATE site_oauth_attempts SET expires_at=NOW()-INTERVAL '1 second'"));
      await beginOAuthLogin(config, "", "/account", "cleanup-ip");
      assert.equal((await firstRow("SELECT COUNT(*)::integer AS total FROM site_oauth_attempts WHERE expires_at<=NOW()"))?.total, 0);
      const live = await completeOAuthLogin(config, await start());
      const changed = await saveOAuthSettings({ enabled: false }, 1);
      assert.equal(changed.settings.enabled, false); assert.equal(changed.settings.clientSecret, ""); assert.equal(await siteUserFromSession(live.sessionToken), null);
      assert.equal((await firstRow("SELECT COUNT(*)::integer AS total FROM site_oauth_attempts"))?.total, 0);
      await assert.rejects(beginOAuthLogin({ ...config, enabled: false }, "", "/account", "new-ip"), authError("disabled"));
      assert.equal(oauthConfigSignature({ ...config, providerName: "Different display name" }), oauthConfigSignature(config));
      await closeDatabase(); await ensureSchema();
      assert.equal((await firstRow("SELECT schema_version FROM install_state"))?.schema_version, 2);
      assert.equal((await getOAuthSettings()).enabled, false);
      assert.equal((await firstRow("SELECT value_json FROM app_settings WHERE key='site.title'"))?.value_json, "Keep customized title");
    });
  } finally {
    await closeDatabase(); await seed.end();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await control.query(`DROP DATABASE ${name}`); await control.end();
  }
});
