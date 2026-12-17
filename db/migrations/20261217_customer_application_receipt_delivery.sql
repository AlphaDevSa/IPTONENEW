ALTER TABLE customer_applications
  ADD COLUMN customer_receipt_delivery_status text
    CHECK (customer_receipt_delivery_status IN ('sent', 'failed')),
  ADD COLUMN customer_receipt_attempted_at timestamptz;
