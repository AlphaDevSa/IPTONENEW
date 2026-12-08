CREATE TABLE IF NOT EXISTS customer_application_documents (
  application_id bigint NOT NULL REFERENCES customer_applications(id) ON DELETE CASCADE,
  document_key text NOT NULL CHECK (
    document_key IN ('proofOfAddress', 'idDocument', 'companyRegistration')
  ),
  content_type text NOT NULL CHECK (
    content_type IN ('application/pdf', 'image/jpeg', 'image/png')
  ),
  extension text NOT NULL CHECK (extension IN ('pdf', 'jpg', 'png')),
  byte_size integer NOT NULL CHECK (byte_size > 0 AND byte_size <= 10485760),
  encrypted_content bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  PRIMARY KEY (application_id, document_key)
);
