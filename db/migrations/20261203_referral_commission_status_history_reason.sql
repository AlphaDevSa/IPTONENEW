ALTER TABLE referral_commission_status_history
  ADD COLUMN IF NOT EXISTS reason varchar(300);
