import "server-only";
import { allRows, mutate, runStatement, toNumber, toStringValue } from "./admin-db";

export const NOVEL_REQUEST_LOG_RETENTION_DAYS = 30;
export interface NovelRequestLogInput {
  operation: string;
  query?: string;
  bookId?: string;
  chapterId?: string;
  statusCode: number;
  resultCount?: number;
  elapsedMs: number;
  errorCode?: string;
}
export interface NovelRequestLog {
  id: number;
  operation: string;
  query: string;
  bookId: string;
  chapterId: string;
  statusCode: number;
  resultCount: number;
  elapsedMs: number;
  errorCode: string;
  createdAt: string;
  expiresAt: string;
}

export async function recordNovelRequest(input: NovelRequestLogInput): Promise<void> {
  await mutate(async db => {
    await runStatement(db, "DELETE FROM novel_request_logs WHERE expires_at <= NOW()");
    await runStatement(db, `INSERT INTO novel_request_logs
      (operation, query_text, book_id, chapter_id, status_code, result_count, elapsed_ms, error_code, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW() + (? * INTERVAL '1 day'))`, [
      input.operation.slice(0, 32), (input.query ?? "").slice(0, 200), (input.bookId ?? "").slice(0, 32),
      (input.chapterId ?? "").slice(0, 32), Math.max(100, Math.min(599, Math.trunc(input.statusCode))),
      Math.max(0, Math.min(1_000_000, Math.trunc(input.resultCount ?? 0))),
      Math.max(0, Math.min(2_147_483_647, Math.round(input.elapsedMs))), (input.errorCode ?? "").slice(0, 64),
      NOVEL_REQUEST_LOG_RETENTION_DAYS,
    ]);
  });
}

const mapLog = (row: Record<string, unknown>): NovelRequestLog => ({
  id: toNumber(row.id), operation: toStringValue(row.operation), query: toStringValue(row.query_text),
  bookId: toStringValue(row.book_id), chapterId: toStringValue(row.chapter_id), statusCode: toNumber(row.status_code),
  resultCount: toNumber(row.result_count), elapsedMs: toNumber(row.elapsed_ms), errorCode: toStringValue(row.error_code),
  createdAt: toStringValue(row.created_at), expiresAt: toStringValue(row.expires_at),
});

export async function listNovelRequestLogs(filters: { query?: string; operation?: string; failedOnly?: boolean; before?: number } = {}) {
  const conditions = ["expires_at > NOW()"], values: (string | number)[] = [];
  if (filters.query?.trim()) { conditions.push("POSITION(LOWER(?) IN LOWER(query_text)) > 0"); values.push(filters.query.trim().slice(0, 100)); }
  if (filters.operation) { conditions.push("operation = ?"); values.push(filters.operation.slice(0, 32)); }
  if (filters.failedOnly) conditions.push("status_code >= 400");
  if (filters.before) { conditions.push("id < ?"); values.push(filters.before); }
  const rows = await allRows(`SELECT id, operation, query_text, book_id, chapter_id, status_code, result_count, elapsed_ms, error_code, created_at, expires_at FROM novel_request_logs WHERE ${conditions.join(" AND ")} ORDER BY id DESC LIMIT 51`, values);
  return { logs: rows.slice(0, 50).map(mapLog), hasMore: rows.length > 50, retentionDays: NOVEL_REQUEST_LOG_RETENTION_DAYS };
}
