export const NOVEL_SETTING_KEYS = {
  enabled: "novel.enabled",
  fullTextEnabled: "novel.fulltext.enabled",
  apiUrl: "novel.fulltext.api_url",
  apiToken: "novel.fulltext.api_token",
} as const;

// The bundled Compose deployment keeps the full-text service on the private
// application network. It is intentionally the only non-TLS HTTP hostname
// allowed besides loopback; arbitrary remote HTTP would make this an SSRF
// surface and would leak the bearer token over the network.
const INTERNAL_FULLTEXT_HOST = "fanqie-fulltext";

export interface FullTextConnection { url: string; token?: string }
export interface NovelServerConfig { enabled: boolean; fullText: FullTextConnection | null }
export interface PublicNovelConfig { enabled: boolean; fullTextConfigured: boolean }

export function validFullTextUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;
  if (Array.from(value).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) return false;
  if (!value.trim()) return true;
  try {
    const url = new URL(value.trim());
    const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
    const privateComposeService = url.hostname === INTERNAL_FULLTEXT_HOST;
    return (url.protocol === "https:" || ((local || privateComposeService) && url.protocol === "http:")) && !url.username && !url.password && !url.search && !url.hash;
  } catch { return false; }
}

export function validNovelSettingValues(values: Record<string, unknown>) {
  for (const [key, value] of Object.entries(values)) {
    if ((key === NOVEL_SETTING_KEYS.enabled || key === NOVEL_SETTING_KEYS.fullTextEnabled) && typeof value !== "boolean") return false;
    if (key === NOVEL_SETTING_KEYS.apiUrl && !validFullTextUrl(value)) return false;
    if (key === NOVEL_SETTING_KEYS.apiToken && (typeof value !== "string" || value.length > 8192 || /[\r\n]/.test(value))) return false;
    if (key.startsWith("novel.") && !Object.values<string>(NOVEL_SETTING_KEYS).includes(key)) return false;
  }
  return true;
}

export function resolveNovelConfig(values: Record<string, unknown>, environment: { url?: string; token?: string } = {}): NovelServerConfig {
  if (!validNovelSettingValues(values)) throw new Error("invalid_novel_settings");
  const enabled = values[NOVEL_SETTING_KEYS.enabled] !== false;
  const fullTextEnabled = values[NOVEL_SETTING_KEYS.fullTextEnabled] !== false;
  if (!fullTextEnabled || !enabled) return { enabled, fullText: null };
  const savedUrl = String(values[NOVEL_SETTING_KEYS.apiUrl] || "").trim();
  const url = savedUrl || environment.url?.trim() || "";
  // Clearing a custom URL restores the built-in service even when the admin form
  // has preserved the old remote token. Never forward the local key to a custom URL.
  const savedToken = String(values[NOVEL_SETTING_KEYS.apiToken] || "");
  const localService = !savedUrl && url === `http://${INTERNAL_FULLTEXT_HOST}:18921`;
  const environmentToken = savedUrl ? "" : environment.token || "";
  const rawToken = localService ? environmentToken || savedToken : savedToken || environmentToken;
  if (!validFullTextUrl(url) || /[\r\n]/.test(rawToken) || rawToken.length > 8192) throw new Error("invalid_novel_settings");
  const token = rawToken.trim();
  return { enabled, fullText: url ? { url, token: token || undefined } : null };
}

export function publicNovelConfig(config: NovelServerConfig): PublicNovelConfig {
  return { enabled: config.enabled, fullTextConfigured: config.fullText !== null };
}
