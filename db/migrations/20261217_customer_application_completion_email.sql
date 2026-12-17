CREATE TABLE IF NOT EXISTS customer_application_email_templates (
  template_key text PRIMARY KEY CHECK (template_key = 'completed'),
  subject text NOT NULL,
  html_body text NOT NULL,
  updated_by text REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW(),
  CHECK (length(trim(subject)) > 0),
  CHECK (length(trim(html_body)) > 0)
);
