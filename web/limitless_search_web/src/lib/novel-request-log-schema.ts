/** Additive, repeatable schema for administrator-visible Fanqie request history. */
export const novelRequestLogSchema = `
CREATE TABLE IF NOT EXISTS novel_request_logs (
  id BIGSERIAL PRIMARY KEY,
  operation TEXT NOT NULL,
  query_text TEXT NOT NULL DEFAULT '',
  book_id TEXT NOT NULL DEFAULT '',
  chapter_id TEXT NOT NULL DEFAULT '',
  status_code INTEGER NOT NULL,
  result_count INTEGER NOT NULL DEFAULT 0,
  elapsed_ms INTEGER NOT NULL DEFAULT 0,
  error_code TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_novel_request_logs_expiry ON novel_request_logs(expires_at);
CREATE INDEX IF NOT EXISTS idx_novel_request_logs_created ON novel_request_logs(id DESC);
CREATE INDEX IF NOT EXISTS idx_novel_request_logs_operation ON novel_request_logs(operation, id DESC);
`;
