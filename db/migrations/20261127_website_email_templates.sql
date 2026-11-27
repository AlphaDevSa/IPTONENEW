CREATE TABLE IF NOT EXISTS submission_email_templates (
  id bigserial PRIMARY KEY,
  form_key text NOT NULL,
  recipient_type text NOT NULL CHECK (recipient_type IN ('sales', 'customer')),
  subject text NOT NULL,
  html_body text NOT NULL,
  updated_by text REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW(),
  CONSTRAINT submission_email_templates_form_recipient_unique UNIQUE (form_key, recipient_type),
  CHECK (length(trim(subject)) > 0),
  CHECK (length(trim(html_body)) > 0)
);
