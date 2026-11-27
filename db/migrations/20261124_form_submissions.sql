CREATE TABLE IF NOT EXISTS form_submissions (
  id bigserial PRIMARY KEY,
  capture_token uuid NOT NULL UNIQUE,
  form_name text NOT NULL,
  source_path text NOT NULL,
  submitted_email text,
  fields jsonb NOT NULL,
  channel text NOT NULL CHECK (channel IN ('formspree', 'order_email', 'affiliate_signup')),
  delivery_status text NOT NULL CHECK (delivery_status IN ('received', 'email_pending', 'sent', 'delivery_failed')),
  delivery_failures text[] NOT NULL DEFAULT '{}'
    CHECK (delivery_failures <@ ARRAY['sales_notification', 'customer_confirmation']::text[]),
  created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS form_submissions_created_at_idx
  ON form_submissions (created_at DESC);
CREATE INDEX IF NOT EXISTS form_submissions_form_name_idx
  ON form_submissions (form_name);
CREATE INDEX IF NOT EXISTS form_submissions_submitted_email_idx
  ON form_submissions (submitted_email);
