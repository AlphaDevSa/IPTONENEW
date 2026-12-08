CREATE TABLE IF NOT EXISTS customer_applications (
  id bigserial PRIMARY KEY,
  order_submission_id bigint UNIQUE REFERENCES form_submissions(id) ON DELETE SET NULL,
  order_reference text NOT NULL UNIQUE,
  form_key text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  application_data_encrypted text,
  documents jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  submitted_at timestamptz
);

CREATE INDEX IF NOT EXISTS customer_applications_created_at_idx
  ON customer_applications (created_at DESC);

CREATE INDEX IF NOT EXISTS customer_applications_pending_idx
  ON customer_applications (expires_at)
  WHERE submitted_at IS NULL;
