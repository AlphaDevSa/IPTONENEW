ALTER TABLE referral_commissions
  ADD COLUMN IF NOT EXISTS order_submission_id bigint REFERENCES form_submissions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS customer_name text,
  ADD COLUMN IF NOT EXISTS order_reference text;

CREATE UNIQUE INDEX IF NOT EXISTS referral_commissions_order_submission_id_idx
  ON referral_commissions (order_submission_id)
  WHERE order_submission_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS referral_order_attributions (
  id bigserial PRIMARY KEY,
  order_submission_id bigint NOT NULL UNIQUE REFERENCES form_submissions(id) ON DELETE CASCADE,
  profile_id bigint NOT NULL REFERENCES referral_profiles(id) ON DELETE RESTRICT,
  referral_code text NOT NULL,
  affiliate_name text NOT NULL,
  affiliate_email text NOT NULL DEFAULT '',
  affiliate_company text NOT NULL DEFAULT '',
  affiliate_phone text NOT NULL DEFAULT '',
  customer_name text NOT NULL,
  order_reference text NOT NULL,
  service_path text NOT NULL,
  source_path text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'rejected')),
  sale_amount_cents bigint
    CHECK (sale_amount_cents IS NULL OR sale_amount_cents > 0),
  commission_id bigint UNIQUE REFERENCES referral_commissions(id) ON DELETE SET NULL,
  decision_note text,
  reviewed_by text REFERENCES app_users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS referral_order_attributions_status_created_idx
  ON referral_order_attributions (status, created_at DESC);

CREATE INDEX IF NOT EXISTS referral_order_attributions_profile_created_idx
  ON referral_order_attributions (profile_id, created_at DESC);
