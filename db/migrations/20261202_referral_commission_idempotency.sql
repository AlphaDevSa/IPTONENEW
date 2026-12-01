ALTER TABLE referral_commissions
  ADD COLUMN IF NOT EXISTS idempotency_key text;

CREATE UNIQUE INDEX IF NOT EXISTS referral_commissions_created_by_idempotency_key_idx
  ON referral_commissions (created_by, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
