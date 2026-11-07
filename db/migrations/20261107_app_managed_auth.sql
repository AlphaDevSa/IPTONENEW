CREATE TABLE IF NOT EXISTS app_users (
  id text PRIMARY KEY,
  email text NOT NULL UNIQUE,
  first_name text NOT NULL,
  last_name text NOT NULL,
  whatsapp_number text NOT NULL DEFAULT '',
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin', 'affiliate')),
  is_active boolean NOT NULL DEFAULT TRUE,
  email_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app_auth_sessions (
  token_hash text PRIMARY KEY,
  user_id text NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS app_auth_sessions_user_id_idx ON app_auth_sessions(user_id);
CREATE INDEX IF NOT EXISTS app_auth_sessions_expiry_idx ON app_auth_sessions(expires_at);

CREATE TABLE IF NOT EXISTS app_password_reset_tokens (
  token_hash text PRIMARY KEY,
  user_id text NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_by text REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS app_password_reset_tokens_user_id_idx ON app_password_reset_tokens(user_id);
CREATE INDEX IF NOT EXISTS app_password_reset_tokens_expiry_idx ON app_password_reset_tokens(expires_at);

ALTER TABLE referral_profiles ALTER COLUMN clerk_user_id DROP NOT NULL;
ALTER TABLE referral_profiles ADD COLUMN IF NOT EXISTS user_id text REFERENCES app_users(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS referral_profiles_user_id_idx
  ON referral_profiles(user_id) WHERE user_id IS NOT NULL;
