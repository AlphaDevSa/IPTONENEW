ALTER TABLE referral_commissions
  ADD COLUMN IF NOT EXISTS sale_amount_cents bigint
    CHECK (sale_amount_cents IS NULL OR sale_amount_cents > 0),
  ADD COLUMN IF NOT EXISTS commission_rate_percent numeric(5, 2)
    CHECK (
      commission_rate_percent IS NULL
      OR (commission_rate_percent >= 0 AND commission_rate_percent <= 100)
    );
