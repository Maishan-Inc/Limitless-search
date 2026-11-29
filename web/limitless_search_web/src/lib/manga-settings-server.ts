import "server-only";
import { createHash } from "node:crypto";
import { firstRow, toStringValue } from "./admin-db";
import { mangaNodeConfigured } from "./manga/node-server";
import { blockedMangaSourceConfig, defaultMangaSources, MANGA_SOURCE_SETTING_KEY, parseMangaSourceSettings, type PublicMangaSourceConfig } from "./manga/source-settings";
import type { ProviderId } from "./manga/types";

/** Read one non-secret row. Missing row uses versioned defaults; failed/invalid reads deny requests. */
export async function getPublicMangaSourceConfig(): Promise<PublicMangaSourceConfig> {
  const nodeState = mangaNodeConfigured() ? "configured" : "unconfigured";
  try {
    const row = await firstRow("SELECT value_json, updated_at, updated_by_admin_id FROM app_settings WHERE key = ? LIMIT 1", [MANGA_SOURCE_SETTING_KEY]);
    if (!row) return { ...defaultMangaSources(), policyState: "default", revision: null, nodeState };
    let value: unknown = row.value_json;
    if (typeof value === "string") { try { value = JSON.parse(value); } catch { return blockedMangaSourceConfig("invalid", nodeState); } }
    const settings = parseMangaSourceSettings(value);
    if (!settings) return blockedMangaSourceConfig("invalid", nodeState);
    const revision = createHash("sha256").update(JSON.stringify(settings) + toStringValue(row.updated_at)).digest("hex");
    return { ...settings, revision, nodeState, policyState: row.updated_by_admin_id == null ? "default" : "saved" };
  } catch { return blockedMangaSourceConfig("unavailable", nodeState); }
}
export async function mangaServerSourcePermission(id: ProviderId): Promise<"allowed" | "source_disabled" | "source_config_unavailable"> {
  const config = await getPublicMangaSourceConfig();
  if (["invalid", "unavailable"].includes(config.policyState)) return "source_config_unavailable";
  return config.sources.find(s => s.providerId === id)?.enabled ? "allowed" : "source_disabled";
}
