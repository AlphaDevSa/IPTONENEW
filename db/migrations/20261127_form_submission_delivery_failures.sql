ALTER TABLE form_submissions
  ADD COLUMN IF NOT EXISTS delivery_failures text[] NOT NULL DEFAULT '{}';

ALTER TABLE form_submissions
  DROP CONSTRAINT IF EXISTS form_submissions_delivery_failures_check;

ALTER TABLE form_submissions
  ADD CONSTRAINT form_submissions_delivery_failures_check
  CHECK (delivery_failures <@ ARRAY['sales_notification', 'customer_confirmation']::text[]);
