import "server-only";
import { allRows, mutate, runStatement } from "./admin-db";
import { updateSettingValues } from "./app-settings";
import { settingDefinitions as d, type SettingValue } from "./settings-definitions";
import { hashOAuthValue, safeOAuthURL } from "./oauth-oidc";
import { MemberAuthError, type OAuthSettings } from "./member-types";

export const OAUTH_SCOPES = ["openid", "profile", "email", "groups", "level"];
export const USER_SESSION_COOKIE = "limitless-user-session";
export const OAUTH_BROWSER_COOKIE = "limitless-oauth-browser";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export async function getOAuthSettings(): Promise<OAuthSettings> {
  const rows = await allRows("SELECT key, value_json FROM app_settings WHERE category = 'oauth'");
  const values = new Map(rows.map(row => [row.key, row.value_json]));
  const read = (definition: { key: string; defaultValue: SettingValue }) => values.has(definition.key) ? values.get(definition.key) : definition.defaultValue;
  const text = (definition: { key: string; defaultValue: string }) => { const value = read(definition); return typeof value === "string" ? value : definition.defaultValue; };
  const scopes = read(d.oauthScopes);
  return {
    enabled: read(d.oauthEnabled) === true,
    providerName: text(d.oauthProviderName), issuer: text(d.oauthIssuer), siteUrl: text(d.oauthSiteUrl),
    clientId: text(d.oauthClientId), clientSecret: text(d.oauthClientSecret),
    scopes: Array.isArray(scopes) && scopes.every(x => typeof x === "string") ? scopes : [...d.oauthScopes.defaultValue],
  };
}

export function validateOAuthSettings(settings: OAuthSettings): OAuthSettings {
  if (typeof settings.enabled !== "boolean" || typeof settings.providerName !== "string" || !settings.providerName.trim() || settings.providerName.length > 80 || typeof settings.clientId !== "string" || settings.clientId.length > 256 || typeof settings.clientSecret !== "string" || settings.clientSecret.length > 4096 || !Array.isArray(settings.scopes) || settings.scopes.length > 5 || !settings.scopes.every(code => OAUTH_SCOPES.includes(code)) || !settings.scopes.includes("openid")) throw new MemberAuthError("configuration");
  const issuer = safeOAuthURL(settings.issuer.trim()), siteUrl = safeOAuthURL(settings.siteUrl.trim(), true);
  if (settings.enabled && (!settings.clientId.trim() || !settings.clientSecret.trim())) throw new MemberAuthError("configuration");
  return { ...settings, issuer, siteUrl, providerName: settings.providerName.trim(), clientId: settings.clientId.trim(), clientSecret: settings.clientSecret.trim(), scopes: OAUTH_SCOPES.filter(code => settings.scopes.includes(code)) };
}

export const oauthConfigSignature = (settings: OAuthSettings) => hashOAuthValue(JSON.stringify([settings.enabled, settings.issuer, settings.siteUrl, settings.clientId, settings.clientSecret, settings.scopes]));
export const oauthCallbackURL = (settings: OAuthSettings) => `${settings.siteUrl}/api/auth/oauth/callback`;

export async function saveOAuthSettings(input: Record<string, unknown>, adminId: number) {
  const previous = await getOAuthSettings();
  const candidate = { ...previous };
  for (const key of ["enabled", "providerName", "issuer", "siteUrl", "clientId", "scopes"] as const) {
    if (key in input) Object.assign(candidate, { [key]: input[key] });
  }
  if (input.clientSecret !== undefined) {
    if (typeof input.clientSecret !== "string") throw new MemberAuthError("configuration");
    if (input.clientSecret.trim()) candidate.clientSecret = input.clientSecret;
  }
  if (input.clearSecret === true) candidate.clientSecret = "";
  const validated = validateOAuthSettings(candidate);
  await updateSettingValues({
    [d.oauthEnabled.key]: validated.enabled, [d.oauthProviderName.key]: validated.providerName,
    [d.oauthIssuer.key]: validated.issuer, [d.oauthSiteUrl.key]: validated.siteUrl,
    [d.oauthClientId.key]: validated.clientId, [d.oauthClientSecret.key]: validated.clientSecret,
    [d.oauthScopes.key]: validated.scopes,
  }, { adminId });
  if (oauthConfigSignature(previous) !== oauthConfigSignature(validated)) {
    await mutate(async db => {
      await runStatement(db, "DELETE FROM site_oauth_attempts");
      await runStatement(db, "DELETE FROM site_user_sessions");
    });
  }
  return { settings: { ...validated, clientSecret: "" }, secretConfigured: !!validated.clientSecret, callbackUrl: oauthCallbackURL(validated) };
}

export function siteSessionCookieOptions(settings: OAuthSettings, expires: Date) {
  return { httpOnly: true, secure: new URL(settings.siteUrl).protocol === "https:", sameSite: "lax" as const, path: "/", expires };
}
