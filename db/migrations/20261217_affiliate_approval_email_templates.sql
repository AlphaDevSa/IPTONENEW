ALTER TABLE affiliate_email_templates
  ADD COLUMN IF NOT EXISTS send_on_approval boolean NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS affiliate_email_templates_single_approval_active_idx
  ON affiliate_email_templates (send_on_approval)
  WHERE send_on_approval = TRUE AND is_active = TRUE;
