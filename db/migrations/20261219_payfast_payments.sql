CREATE TABLE IF NOT EXISTS payfast_payment_attempts (
  id uuid PRIMARY KEY,
  order_reference text NOT NULL REFERENCES customer_applications(order_reference) ON DELETE CASCADE,
  transaction_id text NOT NULL UNIQUE,
  merchant_mode text NOT NULL CHECK (merchant_mode IN ('sandbox', 'live')),
  payment_frequency text NOT NULL CHECK (payment_frequency IN ('monthly', 'mixed', 'none')),
  amount_due_now_cents integer NOT NULL CHECK (amount_due_now_cents >= 0),
  monthly_recurring_cents integer NOT NULL CHECK (monthly_recurring_cents >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'complete', 'failed', 'cancelled')),
  subscription_token text UNIQUE,
  last_payment_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS payfast_payment_attempts_order_reference_idx
  ON payfast_payment_attempts (order_reference, created_at DESC);

CREATE TABLE IF NOT EXISTS payfast_payment_transactions (
  id bigserial PRIMARY KEY,
  attempt_id uuid NOT NULL REFERENCES payfast_payment_attempts(id) ON DELETE CASCADE,
  payfast_payment_id text NOT NULL UNIQUE,
  payment_status text NOT NULL,
  amount_gross_cents integer NOT NULL CHECK (amount_gross_cents >= 0),
  received_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS payfast_payment_transactions_attempt_id_idx
  ON payfast_payment_transactions (attempt_id, received_at DESC);

CREATE TABLE IF NOT EXISTS payfast_subscription_cancellations (
  id bigserial PRIMARY KEY,
  attempt_id uuid NOT NULL REFERENCES payfast_payment_attempts(id) ON DELETE CASCADE,
  requested_by text REFERENCES app_users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'cancelled', 'failed')),
  requested_at timestamptz NOT NULL DEFAULT NOW(),
  completed_at timestamptz,
  result_message text,
  provider_status_code smallint
);

CREATE INDEX IF NOT EXISTS payfast_subscription_cancellations_attempt_id_idx
  ON payfast_subscription_cancellations (attempt_id, id DESC);

CREATE UNIQUE INDEX IF NOT EXISTS payfast_subscription_cancellations_one_pending_idx
  ON payfast_subscription_cancellations (attempt_id)
  WHERE status = 'pending';
