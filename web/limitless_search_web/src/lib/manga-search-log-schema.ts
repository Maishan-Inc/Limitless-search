/** Additive, repeatable migration; existing installation and member data are preserved. */
export const mangaSearchLogSchema = `
CREATE TABLE IF NOT EXISTS manga_schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS manga_search_logs (
  id BIGSERIAL PRIMARY KEY,
  search_id UUID NOT NULL,
  keyword TEXT NOT NULL,
  searched_keyword TEXT NOT NULL,
  content_language TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  state TEXT NOT NULL,
  page_count INTEGER NOT NULL DEFAULT 0,
  returned_count INTEGER NOT NULL DEFAULT 0,
  elapsed_ms INTEGER NOT NULL DEFAULT 0,
  result_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  error_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_manga_search_logs_expiry ON manga_search_logs(expires_at);
CREATE INDEX IF NOT EXISTS idx_manga_search_logs_search ON manga_search_logs(search_id, id);
CREATE INDEX IF NOT EXISTS idx_manga_search_logs_created ON manga_search_logs(id DESC);
INSERT INTO manga_schema_migrations (version) VALUES (1) ON CONFLICT DO NOTHING;
`;
