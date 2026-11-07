ALTER TABLE referral_profiles
  ADD COLUMN IF NOT EXISTS landing_path text NOT NULL DEFAULT '/'
  CHECK (
    landing_path LIKE '/%'
    AND landing_path NOT LIKE '//%'
    AND position('?' in landing_path) = 0
    AND position('#' in landing_path) = 0
  );
