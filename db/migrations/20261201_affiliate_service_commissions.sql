CREATE TABLE IF NOT EXISTS referral_service_commission_rates (
  profile_id bigint NOT NULL REFERENCES referral_profiles(id) ON DELETE CASCADE,
  service_path text NOT NULL
    CHECK (
      service_path LIKE '/%'
      AND service_path NOT LIKE '//%'
      AND position('?' in service_path) = 0
      AND position('#' in service_path) = 0
    ),
  commission_percent numeric(5, 2) NOT NULL
    CHECK (commission_percent >= 0 AND commission_percent <= 100),
  updated_at timestamptz NOT NULL DEFAULT NOW(),
  PRIMARY KEY (profile_id, service_path)
);

ALTER TABLE referral_commissions
  ADD COLUMN IF NOT EXISTS service_path text
    CHECK (
      service_path IS NULL
      OR (
        service_path LIKE '/%'
        AND service_path NOT LIKE '//%'
        AND position('?' in service_path) = 0
        AND position('#' in service_path) = 0
      )
    );
