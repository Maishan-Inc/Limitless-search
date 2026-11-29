import "server-only";
import { allRows } from "../admin-db";
import { SourceError } from "./http";
import { NOVEL_SETTING_KEYS, resolveNovelConfig, type NovelServerConfig } from "./settings";

// Read only this channel's rows; public responses are projected separately.
// A failed settings read must not silently re-enable a disabled channel.
export async function getNovelServerConfig(): Promise<NovelServerConfig> {
  try {
    const keys = Object.values(NOVEL_SETTING_KEYS);
    const rows = await allRows(`SELECT key, value_json FROM app_settings WHERE key IN (${keys.map(() => "?").join(", ")})`, keys);
    const values: Record<string, unknown> = {};
    // pg already decodes JSONB. Parsing again would turn a token such as
    // "true" into a boolean or strip quotes belonging to a real credential.
    for (const row of rows) values[String(row.key)] = row.value_json;
    return resolveNovelConfig(values, { url: process.env.NOVEL_FULLTEXT_API_URL, token: process.env.NOVEL_FULLTEXT_API_TOKEN });
  } catch { throw new SourceError(503); }
}
