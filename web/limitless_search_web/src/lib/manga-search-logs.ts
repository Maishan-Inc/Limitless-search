import "server-only";
import { allRows, firstRow, mutate, queryFirstRow, runStatement, toNumber, toStringValue } from "./admin-db";
import { DEFAULT_MANGA_LOG_RETENTION_DAYS, MANGA_LOG_RETENTION_KEY, validMangaLogRetention } from "./manga/search-log-settings";
import type { MangaFullSearchResult } from "./manga/search-all";
import type { MangaError, MangaItem, ProviderId } from "./manga/types";
import { getPublicMangaSourceConfig } from "./manga-settings-server";

export interface MangaSearchLogSummary {
  id: number; searchId: string; keyword: string; searchedKeyword: string; contentLanguage: string; providerId: ProviderId; state: string;
  pages: number; count: number; elapsedMs: number; createdAt: string; expiresAt: string; hasError: boolean;
}
export interface MangaSearchLogDetail extends MangaSearchLogSummary { items: MangaItem[]; error: MangaError | readonly MangaError[] | null; }
function retentionValue(value: unknown): number {
  let parsed = value;
  if (typeof value === "string") { try { parsed = JSON.parse(value); } catch { parsed = undefined; } }
  return validMangaLogRetention(parsed) ? parsed : DEFAULT_MANGA_LOG_RETENTION_DAYS;
}
export async function getMangaLogRetention(): Promise<number> {
  const row = await firstRow("SELECT value_json FROM app_settings WHERE key = ?", [MANGA_LOG_RETENTION_KEY]);
  return retentionValue(row?.value_json);
}
export async function pruneMangaSearchLogs(): Promise<void> {
  await mutate(db => runStatement(db, "DELETE FROM manga_search_logs WHERE expires_at <= NOW()"));
}
export async function applyMangaLogRetention(days: number): Promise<void> {
  if (!validMangaLogRetention(days)) throw new Error("invalid_manga_log_retention");
  await mutate(async db => {
    await runStatement(db, "UPDATE manga_search_logs SET expires_at = created_at + (? * INTERVAL '1 day')", [days]);
    await runStatement(db, "DELETE FROM manga_search_logs WHERE expires_at <= NOW()");
  });
}
export async function recordMangaSearch(searchId: string, result: MangaFullSearchResult): Promise<void> {
  await mutate(async db => {
    const row = await queryFirstRow(db, "SELECT value_json FROM app_settings WHERE key = ?", [MANGA_LOG_RETENTION_KEY]);
    const days = retentionValue(row?.value_json);
    await runStatement(db, "DELETE FROM manga_search_logs WHERE expires_at <= NOW()");
    const error = result.error ?? (result.data?.warnings?.length ? result.data.warnings : null);
    await runStatement(db, `INSERT INTO manga_search_logs
      (search_id, keyword, searched_keyword, content_language, provider_id, state, page_count, returned_count, elapsed_ms, result_json, error_json, expires_at)
      VALUES (?::uuid, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?::jsonb, NOW() + (? * INTERVAL '1 day'))`,
    [searchId, result.keyword, result.searchedKeyword, result.contentLanguage, result.providerId, result.state, result.pages, result.data?.items.length ?? 0, Math.min(2147483647, Math.round(result.elapsedMs)), JSON.stringify(result.data?.items ?? []), error ? JSON.stringify(error) : null, days]);
  });
}
const summary = (row: Record<string, unknown>): MangaSearchLogSummary => ({
  id: toNumber(row.id), searchId: toStringValue(row.search_id), keyword: toStringValue(row.keyword), searchedKeyword: toStringValue(row.searched_keyword),
  contentLanguage: toStringValue(row.content_language), providerId: toStringValue(row.provider_id) as ProviderId, state: toStringValue(row.state),
  pages: toNumber(row.page_count), count: toNumber(row.returned_count), elapsedMs: toNumber(row.elapsed_ms), createdAt: toStringValue(row.created_at), expiresAt: toStringValue(row.expires_at), hasError: Boolean(row.has_error),
});
export async function listMangaSearchLogs(filters: { keyword?: string; providerId?: ProviderId; state?: string; before?: number } = {}) {
  await pruneMangaSearchLogs();
  const conditions = ["expires_at > NOW()"], values: (string | number)[] = [];
  if (filters.keyword?.trim()) { conditions.push("POSITION(LOWER(?) IN LOWER(keyword)) > 0"); values.push(filters.keyword.trim().slice(0, 100)); }
  if (filters.providerId) { conditions.push("provider_id = ?"); values.push(filters.providerId); }
  if (filters.state === "failed") conditions.push("state NOT IN ('success', 'empty', 'partial')");
  else if (filters.state) { conditions.push("state = ?"); values.push(filters.state); }
  if (filters.before) { conditions.push("id < ?"); values.push(filters.before); }
  const rows = await allRows(`SELECT id, search_id, keyword, searched_keyword, content_language, provider_id, state, page_count, returned_count, elapsed_ms, created_at, expires_at, error_json IS NOT NULL AS has_error FROM manga_search_logs WHERE ${conditions.join(" AND ")} ORDER BY id DESC LIMIT 51`, values);
  return { logs: rows.slice(0, 50).map(summary), hasMore: rows.length > 50, retentionDays: await getMangaLogRetention() };
}
export async function getMangaSearchLog(id: number): Promise<MangaSearchLogDetail | null> {
  const row = await firstRow("SELECT *, error_json IS NOT NULL AS has_error FROM manga_search_logs WHERE id = ? AND expires_at > NOW()", [id]);
  return row ? { ...summary(row), items: row.result_json as MangaItem[], error: row.error_json as MangaSearchLogDetail["error"] } : null;
}

/** Recent search observations. Never probe upstream sites or expose search terms. */
export async function getMangaSourceHealth() {
  const [config, rows] = await Promise.all([
    getPublicMangaSourceConfig(),
    allRows(`SELECT DISTINCT ON (provider_id) provider_id, state, elapsed_ms, created_at,
        error_json->>'code' AS error_code, error_json->>'httpStatus' AS upstream_status
      FROM manga_search_logs
      WHERE expires_at > NOW() AND created_at >= NOW() - INTERVAL '24 hours'
        AND state NOT IN ('cancelled', 'unconfigured')
        AND COALESCE(error_json->>'code', '') NOT IN ('SOURCE_DISABLED', 'INVALID_REQUEST', 'INVALID_KEYWORD_LENGTH')
      ORDER BY provider_id, id DESC`),
  ]);
  const byProvider = new Map(rows.map(row => [row.provider_id, row]));
  return {
    nodeState: config.nodeState,
    policyState: config.policyState,
    sources: config.sources.map(source => {
      const row = byProvider.get(source.providerId);
      return {
        providerId: source.providerId,
        enabled: source.enabled,
        state: !source.enabled ? "disabled" : row ? toStringValue(row.state) : "unknown",
        observedAt: row ? toStringValue(row.created_at) : null,
        elapsedMs: row ? toNumber(row.elapsed_ms) : null,
        errorCode: row?.error_code ? toStringValue(row.error_code) : null,
        upstreamStatus: row?.upstream_status ? toNumber(row.upstream_status) : null,
      };
    }),
  };
}
