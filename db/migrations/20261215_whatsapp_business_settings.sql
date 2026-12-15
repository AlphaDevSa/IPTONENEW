CREATE TABLE IF NOT EXISTS whatsapp_business_settings (
  id smallint PRIMARY KEY CHECK (id = 1),
  encrypted_payload text NOT NULL,
  updated_by text REFERENCES app_users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW()
);
