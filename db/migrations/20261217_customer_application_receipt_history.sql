CREATE TABLE IF NOT EXISTS customer_application_receipt_deliveries (
  id bigserial PRIMARY KEY,
  application_id bigint NOT NULL REFERENCES customer_applications(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('submission', 'admin_resend')),
  delivery_status text NOT NULL CHECK (delivery_status IN ('sent', 'failed')),
  attempted_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS customer_application_receipt_deliveries_application_attempted_idx
  ON customer_application_receipt_deliveries (application_id, attempted_at DESC, id DESC);
