CREATE TABLE IF NOT EXISTS affiliate_email_templates (
  id bigserial PRIMARY KEY,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  subject text NOT NULL,
  html_body text NOT NULL,
  is_active boolean NOT NULL DEFAULT TRUE,
  send_on_signup boolean NOT NULL DEFAULT FALSE,
  created_by text REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW(),
  CHECK (length(trim(name)) > 0),
  CHECK (length(trim(subject)) > 0),
  CHECK (length(trim(html_body)) > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS affiliate_email_templates_single_signup_active_idx
  ON affiliate_email_templates (send_on_signup)
  WHERE send_on_signup = TRUE AND is_active = TRUE;
