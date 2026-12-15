CREATE TABLE IF NOT EXISTS whatsapp_otp_challenges (
  id uuid PRIMARY KEY,
  phone_hash text NOT NULL,
  code_hash text,
  verification_token_hash text,
  status text NOT NULL
    CHECK (status IN ('sending', 'sent', 'verified', 'used', 'failed', 'locked')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0 AND attempts <= 5),
  created_at timestamptz NOT NULL DEFAULT NOW(),
  sent_at timestamptz,
  expires_at timestamptz NOT NULL,
  verified_at timestamptz,
  consumed_at timestamptz
);

CREATE INDEX IF NOT EXISTS whatsapp_otp_challenges_phone_sent_idx
  ON whatsapp_otp_challenges (phone_hash, sent_at DESC)
  WHERE sent_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS whatsapp_otp_challenges_expiry_idx
  ON whatsapp_otp_challenges (expires_at);
