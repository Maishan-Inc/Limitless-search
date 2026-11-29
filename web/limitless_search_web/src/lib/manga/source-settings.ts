import { MANGA_SOURCES } from "./sources";
import { LEGACY_PROVIDER_IDS, PROVIDER_IDS, type ProviderId } from "./types";

export const MANGA_SOURCE_SETTING_KEY = "manga.sources";
export const MANGA_SOURCE_PREFERENCES_KEY = "limitless:manga:source-preferences:v1";
export const MANGA_SOURCE_CONFIG_EVENT_KEY = "limitless:manga:source-config-change:v1";
export const SOURCE_SETTINGS_LIMIT = 4096;
export interface MangaSourceSettings {
  version: 1;
  /** Array order is display order only. No business identity is reconstructed. */
  sources: { providerId: ProviderId; enabled: boolean; publicName?: string }[];
}
export interface MangaSourcePreferences {
  version: 1;
  enabled: Partial<Record<ProviderId, boolean>>;
  order: ProviderId[] | null;
}
export type SourcePolicyState = "default" | "saved" | "invalid" | "unavailable";
export interface PublicMangaSourceConfig extends MangaSourceSettings {
  policyState: SourcePolicyState;
  revision: string | null;
  nodeState: "configured" | "unconfigured";
}
export type SourcePreferenceStatus = "ready" | "invalid" | "old_version" | "unavailable";
export interface SourcePreferenceView { value: MangaSourcePreferences; status: SourcePreferenceStatus; }

export const defaultMangaSources = (): MangaSourceSettings => ({ version: 1, sources: PROVIDER_IDS.map(providerId => ({ providerId, enabled: true })) });
export const defaultSourcePreferences = (): MangaSourcePreferences => ({ version: 1, enabled: {}, order: null });
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const only = (value: Record<string, unknown>, keys: readonly string[]) => Object.keys(value).every(key => keys.includes(key));
const provider = (value: unknown): value is ProviderId => typeof value === "string" && (PROVIDER_IDS as readonly string[]).includes(value);
const bounded = (value: unknown) => { try { return new TextEncoder().encode(JSON.stringify(value)).length <= SOURCE_SETTINGS_LIMIT; } catch { return false; } };
export function sourceDisplayOrder(value: unknown): value is ProviderId[] {
  return Array.isArray(value) && value.every(provider) && new Set(value).size === value.length && (value.length === PROVIDER_IDS.length || (value.length === LEGACY_PROVIDER_IDS.length && value.every(id => (LEGACY_PROVIDER_IDS as readonly string[]).includes(id))));
}
const expandedOrder = (order: readonly ProviderId[]): ProviderId[] => [...order, ...PROVIDER_IDS.filter(id => !order.includes(id))];
export function parseMangaSourceSettings(value: unknown): MangaSourceSettings | null {
  if (!object(value) || !only(value, ["version", "sources"]) || value.version !== 1 || !bounded(value) || !Array.isArray(value.sources)) return null;
  if (!sourceDisplayOrder(value.sources.map(s => object(s) ? s.providerId : null)) || value.sources.some(s => !object(s) || !only(s, ["providerId", "enabled", "publicName"]) || typeof s.enabled !== "boolean" || (s.publicName !== undefined && (typeof s.publicName !== "string" || s.publicName.length > 40 || /[\u0000-\u001f\u007f]/.test(s.publicName))))) return null;
  const sources = value.sources.map(s => ({ providerId: s.providerId as ProviderId, enabled: s.enabled as boolean, ...(typeof s.publicName === "string" && s.publicName.trim() ? { publicName: s.publicName.trim() } : {}) }));
  return { version: 1, sources: [...sources, ...PROVIDER_IDS.filter(id => !sources.some(s => s.providerId === id)).map(providerId => ({ providerId, enabled: true }))] };
}
export function parsePublicMangaSourceConfig(value: unknown): PublicMangaSourceConfig | null {
  if (!object(value) || !only(value, ["version", "sources", "policyState", "revision", "nodeState"]) || !["default", "saved", "invalid", "unavailable"].includes(String(value.policyState)) || !["configured", "unconfigured"].includes(String(value.nodeState)) || !(value.revision === null || (typeof value.revision === "string" && value.revision.length <= 128 && /^[\w.:+-]+$/.test(value.revision)))) return null;
  const settings = parseMangaSourceSettings({ version: value.version, sources: value.sources });
  if (settings && ["invalid", "unavailable"].includes(String(value.policyState))) for (const source of settings.sources) {
    if (!(value.sources as { providerId: ProviderId }[]).some(s => s.providerId === source.providerId)) source.enabled = false;
  }
  if (!settings || (["invalid", "unavailable"].includes(String(value.policyState)) && settings.sources.some(s => s.enabled))) return null;
  return { ...settings, policyState: value.policyState as SourcePolicyState, revision: value.revision as string | null, nodeState: value.nodeState as PublicMangaSourceConfig["nodeState"] };
}
export function blockedMangaSourceConfig(policyState: "invalid" | "unavailable", nodeState: PublicMangaSourceConfig["nodeState"] = "unconfigured"): PublicMangaSourceConfig {
  return { version: 1, sources: PROVIDER_IDS.map(providerId => ({ providerId, enabled: false })), policyState, revision: null, nodeState };
}
export function parseSourcePreferences(raw: string | null): SourcePreferenceView {
  const fallback = (status: SourcePreferenceStatus): SourcePreferenceView => ({ value: defaultSourcePreferences(), status });
  if (raw === null) return fallback("ready");
  if (new TextEncoder().encode(raw).length > SOURCE_SETTINGS_LIMIT) return fallback("invalid");
  try {
    const value: unknown = JSON.parse(raw);
    if (!object(value)) return fallback("invalid");
    if (value.version !== 1) return fallback("old_version");
    if (!only(value, ["version", "enabled", "order"]) || !object(value.enabled) || Object.entries(value.enabled).some(([id, enabled]) => !provider(id) || typeof enabled !== "boolean") || !(value.order === null || sourceDisplayOrder(value.order))) return fallback("invalid");
    return { value: { version: 1, enabled: { ...value.enabled } as MangaSourcePreferences["enabled"], order: value.order === null ? null : expandedOrder(value.order) }, status: "ready" };
  } catch { return fallback("invalid"); }
}
export function effectiveMangaSources(global: PublicMangaSourceConfig, local: MangaSourcePreferences) {
  const ready = global.policyState === "default" || global.policyState === "saved";
  const order = local.order ?? global.sources.map(s => s.providerId);
  return order.map(id => {
    const source = MANGA_SOURCES.find(s => s.id === id)!;
    const globalEnabled = ready && global.sources.find(s => s.providerId === id)!.enabled;
    return { ...source, publicName: global.sources.find(s => s.providerId === id)?.publicName, globalEnabled, localEnabled: local.enabled[id], enabled: globalEnabled && (local.enabled[id] ?? true) };
  });
}
