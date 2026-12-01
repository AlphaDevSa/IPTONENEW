CREATE TABLE IF NOT EXISTS referral_commission_status_history (
  id bigserial PRIMARY KEY,
  commission_id bigint NOT NULL REFERENCES referral_commissions(id) ON DELETE CASCADE,
  previous_status text NOT NULL CHECK (previous_status IN ('pending', 'approved', 'paid')),
  new_status text NOT NULL CHECK (new_status IN ('pending', 'approved', 'paid')),
  changed_by text REFERENCES app_users(id) ON DELETE SET NULL,
  changed_by_email text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS referral_commission_status_history_commission_idx
  ON referral_commission_status_history (commission_id, changed_at DESC, id DESC);
