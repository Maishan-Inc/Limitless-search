// Version 2 is additive and runs under the existing schema initialization lock.
export const memberSchema = `
CREATE TABLE IF NOT EXISTS site_schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS site_users (
  id BIGSERIAL PRIMARY KEY,
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  username TEXT NOT NULL,
  nickname TEXT NOT NULL DEFAULT '',
  display_name TEXT NOT NULL DEFAULT '',
  email TEXT,
  avatar_url TEXT,
  upstream_group TEXT,
  upstream_level INTEGER,
  level INTEGER NOT NULL DEFAULT 1 CHECK (level BETWEEN 1 AND 6),
  group_name TEXT NOT NULL DEFAULT '普通会员',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'banned')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (issuer, subject)
);
CREATE TABLE IF NOT EXISTS site_user_sessions (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES site_users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  config_signature TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS site_oauth_attempts (
  state_hash TEXT PRIMARY KEY,
  browser_hash TEXT NOT NULL,
  config_signature TEXT NOT NULL,
  nonce TEXT NOT NULL,
  code_verifier TEXT NOT NULL,
  return_to TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS site_user_audit_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT REFERENCES site_users(id) ON DELETE SET NULL,
  admin_id BIGINT REFERENCES admin_users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS site_auth_throttles (
  identity_hash TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 1,
  window_start TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS site_user_sessions_expiry ON site_user_sessions(expires_at);
CREATE INDEX IF NOT EXISTS site_user_sessions_user ON site_user_sessions(user_id);
CREATE INDEX IF NOT EXISTS site_oauth_attempts_expiry ON site_oauth_attempts(expires_at);
CREATE INDEX IF NOT EXISTS site_users_status ON site_users(status, created_at DESC);
INSERT INTO site_schema_migrations(version) VALUES (2) ON CONFLICT DO NOTHING;
UPDATE install_state SET schema_version=GREATEST(schema_version, 2) WHERE installed_at IS NOT NULL;
`;
