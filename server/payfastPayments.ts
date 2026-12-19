import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type { Pool, PoolClient } from 'pg';
import { createRateLimiter, requireAdmin, type AuthRequest } from './auth';
import { calculateAuthoritativeOrderPrice } from './orderPricing';
import { getStoredPayFastConfig, type PayFastConfig } from './payfastSettings';

const publicSiteOrigin = 'https://iptone.co.za';
const moneyFromCents = (cents: number) => (cents / 100).toFixed(2);

const sessionKey = () => {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error('SESSION_SECRET is required for PayFast payment links.');
  return crypto.createHash('sha256').update(`iptone-payfast-payment-link-v1:${secret}`).digest();
};

export const createPayFastPaymentLinkToken = (reference: string) =>
  crypto.createHmac('sha256', sessionKey()).update(reference).digest('hex');

export const isValidPayFastPaymentLinkToken = (reference: string, token: string) => {
  if (!/^IPT-\d{4}-\d{6,}$/.test(reference) || !/^[a-f0-9]{64}$/i.test(token)) return false;
  const expected = Buffer.from(createPayFastPaymentLinkToken(reference), 'hex');
  const supplied = Buffer.from(token, 'hex');
  return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
};

const encodePayFastValue = (value: string) => encodeURIComponent(value.trim()).replace(/%20/g, '+');

export const createPayFastSignature = (
  values: Record<string, string>,
  passphrase = '',
) => {
  const pairs = Object.entries(values)
    .filter(([key, value]) => key !== 'signature' && value !== '')
    .map(([key, value]) => `${key}=${encodePayFastValue(value)}`);
  if (passphrase) pairs.push(`passphrase=${encodePayFastValue(passphrase)}`);
  return crypto.createHash('md5').update(pairs.join('&')).digest('hex');
};

const normalizeIncomingFields = (body: unknown) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(body)) {
    if (typeof value !== 'string') return null;
    fields[key] = value;
  }
  return fields;
};

const amountToCents = (value: string) => {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value.trim())) return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0
    ? Math.round(amount * 100)
    : null;
};

const safeHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const formatRand = (cents: number) => `R${moneyFromCents(cents)}`;

const createPayFastApiSignature = (
  values: Record<string, string>,
  passphrase: string,
) => {
  const pairs = Object.entries({ ...values, passphrase })
    .filter(([, value]) => value !== '')
    .sort(([first], [second]) => first.localeCompare(second))
    .map(([key, value]) => `${key}=${encodePayFastValue(value)}`);
  return crypto.createHash('md5').update(pairs.join('&')).digest('hex');
};

type PayFastSubscriptionApiPayload = {
  code?: number;
  status?: string;
  data?: { response?: boolean | { status_text?: string } };
};

const requestPayFastSubscriptionApi = async (
  fetcher: typeof fetch,
  config: PayFastConfig,
  mode: 'sandbox' | 'live',
  token: string,
  action: 'fetch' | 'cancel',
) => {
  const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, '+00:00');
  const headers = {
    'merchant-id': config.merchantId,
    timestamp,
    version: 'v1',
  };
  const signature = createPayFastApiSignature(headers, config.passphrase);
  const testingQuery = mode === 'sandbox' ? '?testing=true' : '';
  const url = `https://api.payfast.co.za/subscriptions/${encodeURIComponent(token)}/${action}${testingQuery}`;
  const response = await fetcher(url, {
    method: action === 'cancel' ? 'PUT' : 'GET',
    headers: { ...headers, signature, accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  let payload: PayFastSubscriptionApiPayload | null = null;
  try {
    payload = await response.json() as PayFastSubscriptionApiPayload;
  } catch {
    // A malformed response is treated as an unconfirmed provider result.
  }
  return { response, payload };
};

const getServerPrice = (
  formKey: string,
  fields: Record<string, string>,
) => {
  if (fields._price_verified !== 'server-v1' || fields._order_form_key !== formKey) return null;
  const priceableFields = { ...fields };
  delete priceableFields._price_verified;
  delete priceableFields._order_form_key;
  return calculateAuthoritativeOrderPrice(formKey as never, priceableFields);
};

export const buildPayFastEmailOptionHtml = async (
  pool: Pool,
  reference: string,
  formKey: string,
  fields: Record<string, string>,
) => {
  let config: PayFastConfig | null;
  try {
    config = await getStoredPayFastConfig(pool);
  } catch {
    return '<p>PayFast is temporarily unavailable. Bank transfer details are below.</p>';
  }
  if (!config) return '<p>PayFast is not configured yet. Bank transfer details are below.</p>';

  const price = getServerPrice(formKey, fields);
  if (!price || price.dueNowCents <= 0) {
    return '<p>Online payment is not available for this order. Please use the bank transfer details below.</p>';
  }
  if (
    price.paymentFrequency === 'mixed'
    || (price.monthlyRecurringCents > 0 && price.monthlyRecurringCents < 500)
    || (price.monthlyRecurringCents > 0 && !config.passphrase)
  ) {
    return '<p>PayFast is not available for this billing combination. Please use the bank transfer details below.</p>';
  }

  const checkoutUrl = new URL('/api/payfast/checkout', publicSiteOrigin);
  checkoutUrl.searchParams.set('reference', reference);
  checkoutUrl.searchParams.set('token', createPayFastPaymentLinkToken(reference));
  const frequencyText = price.monthlyRecurringCents > 0
    ? `Initial payment due now: ${formatRand(price.dueNowCents)}. After the first payment succeeds, PayFast will automatically collect ${formatRand(price.monthlyRecurringCents)} monthly.`
    : `PayFast will charge ${formatRand(price.dueNowCents)} once.`;
  return `<div style="margin:20px 0;padding:18px;border:1px solid #bfdbfe;border-radius:10px;background:#eff6ff;font-family:Arial,sans-serif;color:#172033">
    <h2 style="margin:0 0 8px;font-size:18px">Pay online with PayFast</h2>
    <p style="margin:0 0 14px;font-size:14px;line-height:1.6">${frequencyText}</p>
    <p style="margin:0"><a href="${safeHtml(checkoutUrl.toString())}" style="display:inline-block;padding:12px 18px;border-radius:7px;background:#07539b;color:#ffffff;font-weight:bold;text-decoration:none">Pay with PayFast</a></p>
    <p style="margin:12px 0 0;color:#475569;font-size:12px;line-height:1.5">Your order reference is included with the secure checkout.</p>
  </div>`;
};

const paymentResultPage = (title: string, message: string, status: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${safeHtml(title)} | IPT One</title>
<style>body{font-family:Arial,sans-serif;background:#f1f5f9;color:#172033;margin:0;padding:24px}.card{max-width:620px;margin:8vh auto;background:#fff;border:1px solid #dbe3ef;border-radius:14px;padding:28px;box-shadow:0 12px 32px #0f172a12}a{color:#07539b;font-weight:bold}</style></head>
<body><main class="card"><img src="https://iptone.co.za/images/Logo2.png" width="150" alt="IPT One">
<h1>${safeHtml(title)}</h1><p>${safeHtml(message)}</p>
<p id="payment-status">Payment status: ${safeHtml(status)}</p>
<p><a href="https://iptone.co.za">Return to IPT One</a></p></main></body></html>`;

const resolveOrder = async (pool: Pool, reference: string) => {
  const result = await pool.query<{
    id: string;
    form_key: string;
    submitted_at: string | null;
    fields: Record<string, string> | null;
  }>(
    `SELECT ca.id::text, ca.form_key, ca.submitted_at, fs.fields
     FROM customer_applications ca
     JOIN form_submissions fs ON fs.id = ca.order_submission_id
     WHERE ca.order_reference = $1
     LIMIT 1`,
    [reference],
  );
  const row = result.rows[0];
  if (!row || !row.submitted_at || !row.fields || typeof row.fields !== 'object') return null;
  const fields = row.fields;
  const price = getServerPrice(row.form_key, fields);
  return price ? { applicationId: row.id, formKey: row.form_key, fields, price } : null;
};

const getOrCreateAttempt = async (
  client: PoolClient,
  reference: string,
  mode: PayFastConfig['mode'],
  price: NonNullable<ReturnType<typeof getServerPrice>>,
) => {
  const application = await client.query<{ order_reference: string }>(
    `SELECT order_reference
     FROM customer_applications
     WHERE order_reference = $1
     FOR UPDATE`,
    [reference],
  );
  if (!application.rowCount) throw new Error('Order reference not found.');

  const existing = await client.query<{
    id: string;
    status: string;
    merchant_mode: PayFastConfig['mode'];
    amount_due_now_cents: number;
    monthly_recurring_cents: number;
  }>(
    `SELECT id, status, merchant_mode, amount_due_now_cents, monthly_recurring_cents
     FROM payfast_payment_attempts
     WHERE order_reference = $1
     ORDER BY created_at DESC
     LIMIT 1
     FOR UPDATE`,
    [reference],
  );
  const previous = existing.rows[0];
  if (previous?.status === 'complete') throw new Error('This order already has a successful PayFast payment.');
  if (
    previous?.status === 'pending'
    && previous.merchant_mode === mode
    && Number(previous.amount_due_now_cents) === price.dueNowCents
    && Number(previous.monthly_recurring_cents) === price.monthlyRecurringCents
  ) {
    return previous.id;
  }
  if (previous?.status === 'pending') {
    await client.query(
      `UPDATE payfast_payment_attempts
       SET status = 'cancelled', updated_at = NOW()
       WHERE id = $1`,
      [previous.id],
    );
  }

  const id = crypto.randomUUID();
  await client.query(
    `INSERT INTO payfast_payment_attempts
       (id, order_reference, transaction_id, merchant_mode, payment_frequency,
        amount_due_now_cents, monthly_recurring_cents)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      id,
      reference,
      id,
      mode,
      price.paymentFrequency,
      price.dueNowCents,
      price.monthlyRecurringCents,
    ],
  );
  return id;
};

const buildCheckoutParameters = (
  config: PayFastConfig,
  reference: string,
  transactionId: string,
  orderFields: Record<string, string>,
  price: NonNullable<ReturnType<typeof getServerPrice>>,
) => {
  const firstName = (orderFields.name || '').trim().split(/\s+/)[0] || 'Customer';
  const lastName = (orderFields.name || '').trim().split(/\s+/).slice(1).join(' ');
  const phoneRaw = (orderFields.phone || orderFields.contactNumber || '').replace(/\D/g, '');
  const phone = phoneRaw.startsWith('0') ? `27${phoneRaw.slice(1)}` : phoneRaw;
  const description = `IPT One order ${reference}`.slice(0, 100);
  const parameters: Record<string, string> = {
    merchant_id: config.merchantId,
    merchant_key: config.merchantKey,
    return_url: `${publicSiteOrigin}/api/payfast/return?reference=${encodeURIComponent(reference)}&token=${createPayFastPaymentLinkToken(reference)}&result=returned`,
    cancel_url: `${publicSiteOrigin}/api/payfast/return?reference=${encodeURIComponent(reference)}&token=${createPayFastPaymentLinkToken(reference)}&result=cancelled`,
    notify_url: `${publicSiteOrigin}/api/payfast/itn`,
    name_first: firstName.slice(0, 100),
    name_last: lastName.slice(0, 100),
    email_address: orderFields.email || '',
    m_payment_id: transactionId,
    amount: moneyFromCents(price.dueNowCents),
    item_name: description,
    item_description: `Payment for IPT One order ${reference}`.slice(0, 255),
    custom_str1: reference,
    currency: 'ZAR',
  };
  if (phone) parameters.cell_number = phone.slice(0, 16);
  if (price.monthlyRecurringCents > 0) {
    parameters.subscription_type = '1';
    parameters.frequency = '3';
    parameters.cycles = '0';
    parameters.recurring_amount = moneyFromCents(price.monthlyRecurringCents);
  }
  return parameters;
};

const renderCheckoutPage = (
  config: PayFastConfig,
  params: Record<string, string>,
  price: NonNullable<ReturnType<typeof getServerPrice>>,
) => {
  const signature = createPayFastSignature(params, config.passphrase);
  const values = { ...params, signature };
  const action = config.mode === 'sandbox'
    ? 'https://sandbox.payfast.co.za/eng/process'
    : 'https://www.payfast.co.za/eng/process';
  const inputs = Object.entries(values)
    .map(([name, value]) => `<input type="hidden" name="${safeHtml(name)}" value="${safeHtml(value)}">`)
    .join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Continue to PayFast | IPT One</title>
  <style>body{font-family:Arial,sans-serif;background:#f1f5f9;color:#172033;margin:0;padding:24px}.card{max-width:540px;margin:8vh auto;background:#fff;border:1px solid #dbe3ef;border-radius:14px;padding:28px;text-align:center}button{border:0;border-radius:8px;background:#07539b;color:#fff;font-weight:bold;font-size:16px;padding:13px 20px;cursor:pointer}</style></head><body>
  <main class="card"><img src="https://iptone.co.za/images/Logo2.png" width="150" alt="IPT One"><h1>Secure PayFast checkout</h1>
  ${price.monthlyRecurringCents > 0
    ? `<p><strong>Initial payment due now:</strong> ${formatRand(price.dueNowCents)}</p><p><strong>Automatic monthly payment after the first payment succeeds:</strong> ${formatRand(price.monthlyRecurringCents)}</p>`
    : `<p><strong>One-time payment due now:</strong> ${formatRand(price.dueNowCents)}</p>`}
  <form id="payfast-form" method="post" action="${action}">${inputs}<button type="submit">Continue to PayFast</button></form>
  <p style="font-size:13px;color:#64748b">You are leaving IPT One to complete payment securely with PayFast.</p></main>
  <script>document.getElementById('payfast-form').submit()</script></body></html>`;
};

const validateRemoteItn = async (
  mode: PayFastConfig['mode'],
  fields: Record<string, string>,
  fetcher: typeof fetch,
) => {
  const endpoint = mode === 'sandbox'
    ? 'https://sandbox.payfast.co.za/eng/query/validate'
    : 'https://www.payfast.co.za/eng/query/validate';
  const body = new URLSearchParams(fields);
  const result = await fetcher(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(8000),
  });
  return result.ok && (await result.text()).trim() === 'VALID';
};

export function createPayFastPaymentsRouter(
  pool: Pool,
  fetcher: typeof fetch = fetch,
) {
  const router = Router();
  const checkoutLimit = createRateLimiter('payfast-checkout', 20, 10 * 60 * 1000);

  router.get('/checkout', checkoutLimit, async (request, response) => {
    const reference = typeof request.query.reference === 'string' ? request.query.reference.trim() : '';
    const token = typeof request.query.token === 'string' ? request.query.token.trim() : '';
    if (!isValidPayFastPaymentLinkToken(reference, token)) {
      return response.status(403).type('html').send(paymentResultPage('Invalid payment link', 'This payment link is invalid. Please use the link from your order email.', 'Not started'));
    }

    let client: PoolClient | undefined;
    try {
      const config = await getStoredPayFastConfig(pool);
      if (!config) return response.status(503).type('html').send(paymentResultPage('PayFast unavailable', 'Online payment is not configured. Please use the bank transfer details in your email.', 'Unavailable'));

      const order = await resolveOrder(pool, reference);
      if (!order) return response.status(409).type('html').send(paymentResultPage('Order cannot be paid online', 'This order does not have verified server-side pricing. Please contact IPT One for payment instructions.', 'Unavailable'));
      if (
        order.price.paymentFrequency === 'mixed'
        || (order.price.monthlyRecurringCents > 0 && order.price.monthlyRecurringCents < 500)
        || (order.price.monthlyRecurringCents > 0 && !config.passphrase)
      ) {
        return response.status(409).type('html').send(paymentResultPage('PayFast unavailable for this billing plan', 'This order uses billing periods PayFast cannot safely combine. Please use the bank transfer instructions in your email.', 'Unavailable'));
      }

      client = await pool.connect();
      await client.query('BEGIN');
      const attemptId = await getOrCreateAttempt(client, reference, config.mode, order.price);
      const attempt = await client.query<{ transaction_id: string }>(
        'SELECT transaction_id FROM payfast_payment_attempts WHERE id = $1',
        [attemptId],
      );
      await client.query('COMMIT');
      const params = buildCheckoutParameters(config, reference, attempt.rows[0].transaction_id, order.fields, order.price);
       return response.type('html').send(renderCheckoutPage(config, params, order.price));
    } catch (error) {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      const message = error instanceof Error && error.message.includes('already has a successful')
        ? 'This order already has a successful PayFast payment.'
        : 'Unable to start PayFast checkout. Please use the bank transfer instructions or contact IPT One.';
      const status = message.startsWith('This order') ? 409 : 500;
      return response.status(status).type('html').send(paymentResultPage('Payment not started', message, 'Not started'));
    } finally {
      client?.release();
    }
  });

  router.post('/itn', async (request, response) => {
    const fields = normalizeIncomingFields(request.body);
    if (!fields || !fields.signature || !fields.merchant_id || !fields.payment_status || !fields.pf_payment_id) {
      return response.status(400).send('Invalid ITN');
    }

    let client: PoolClient | undefined;
    try {
      const config = await getStoredPayFastConfig(pool);
      if (!config) return response.status(503).send('PayFast is not configured');
      if (fields.currency !== 'ZAR' || !['COMPLETE', 'FAILED', 'CANCELLED', 'PENDING', 'INCOMPLETE'].includes(fields.payment_status)) {
        return response.status(400).send('Invalid payment currency or status');
      }
      const signature = createPayFastSignature(fields, config.passphrase);
      const expected = Buffer.from(signature, 'hex');
      const supplied = Buffer.from(fields.signature, 'hex');
      if (
        fields.merchant_id !== config.merchantId
        || expected.length !== supplied.length
        || !crypto.timingSafeEqual(expected, supplied)
      ) return response.status(403).send('Invalid signature');

      if (!await validateRemoteItn(config.mode, fields, fetcher)) {
        return response.status(403).send('PayFast validation failed');
      }

      client = await pool.connect();
      await client.query('BEGIN');
      const lookup = await client.query<{
        id: string;
        order_reference: string;
        status: string;
        amount_due_now_cents: number;
        monthly_recurring_cents: number;
        transaction_id: string;
      }>(
        `SELECT id, order_reference, status, amount_due_now_cents, monthly_recurring_cents, transaction_id
         FROM payfast_payment_attempts
         WHERE transaction_id = $1 OR subscription_token = $2
         ORDER BY (transaction_id = $1) DESC
         LIMIT 1
         FOR UPDATE`,
        [fields.m_payment_id || '', fields.token || ''],
      );
      const attempt = lookup.rows[0];
      if (!attempt) {
        await client.query('ROLLBACK');
        return response.status(404).send('Unknown payment attempt');
      }
      if (fields.custom_str1 !== attempt.order_reference) {
        await client.query('ROLLBACK');
        return response.status(400).send('Order reference mismatch');
      }
      const priorTransaction = await client.query<{ id: string; attempt_id: string }>(
        `SELECT id, attempt_id
         FROM payfast_payment_transactions
         WHERE payfast_payment_id = $1`,
        [fields.pf_payment_id],
      );
      if (priorTransaction.rows[0]) {
        if (priorTransaction.rows[0].attempt_id !== attempt.id) {
          await client.query('ROLLBACK');
          return response.status(409).send('Payment transaction already belongs to another order');
        }
        await client.query('COMMIT');
        return response.status(200).send('OK');
      }
      const amountCents = amountToCents(fields.amount_gross || '');
      const expectedAmount = attempt.status === 'complete' && Number(attempt.monthly_recurring_cents) > 0
        ? Number(attempt.monthly_recurring_cents)
        : Number(attempt.amount_due_now_cents);
      if (amountCents === null || amountCents !== expectedAmount) {
        await client.query('ROLLBACK');
        return response.status(400).send('Payment amount mismatch');
      }

      const savedTransaction = await client.query(
        `INSERT INTO payfast_payment_transactions
           (attempt_id, payfast_payment_id, payment_status, amount_gross_cents)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (payfast_payment_id) DO NOTHING
         RETURNING id`,
        [attempt.id, fields.pf_payment_id, fields.payment_status.slice(0, 40), amountCents],
      );
      if (savedTransaction.rowCount) {
        const isComplete = fields.payment_status === 'COMPLETE';
        await client.query(
          `UPDATE payfast_payment_attempts
           SET status = CASE
                 WHEN $2 THEN 'complete'
                 WHEN status = 'pending' AND $3 IN ('FAILED', 'CANCELLED') THEN LOWER($3)
                 ELSE status
               END,
               subscription_token = COALESCE(NULLIF($4, ''), subscription_token),
               last_payment_at = CASE WHEN $2 THEN NOW() ELSE last_payment_at END,
               updated_at = NOW()
           WHERE id = $1`,
          [attempt.id, isComplete, fields.payment_status, fields.token || ''],
        );
      }
      await client.query('COMMIT');
      return response.status(200).send('OK');
    } catch {
      if (client) await client.query('ROLLBACK').catch(() => undefined);
      console.warn('PayFast ITN processing failed.');
      return response.status(500).send('ITN processing failed');
    } finally {
      client?.release();
    }
  });

  router.get('/return', async (request, response) => {
    const reference = typeof request.query.reference === 'string' ? request.query.reference.trim() : '';
    const token = typeof request.query.token === 'string' ? request.query.token.trim() : '';
    if (!isValidPayFastPaymentLinkToken(reference, token)) {
      return response.status(403).type('html').send(paymentResultPage('Invalid payment link', 'This return link is invalid.', 'Unknown'));
    }
    try {
      const result = await pool.query<{ status: string }>(
        `SELECT status
         FROM payfast_payment_attempts
         WHERE order_reference = $1
         ORDER BY created_at DESC
         LIMIT 1`,
        [reference],
      );
      const paymentStatus = result.rows[0]?.status || 'pending';
      const isPaid = paymentStatus === 'complete';
      return response.status(200).type('html').send(paymentResultPage(
        isPaid ? 'Payment received' : request.query.result === 'cancelled' ? 'Payment cancelled' : 'Payment is being confirmed',
        isPaid
          ? `PayFast confirmed payment for order ${reference}.`
          : `We have not received PayFast confirmation for order ${reference} yet. If you completed checkout, allow a few minutes for confirmation. Otherwise use the bank transfer details in your email.`,
        paymentStatus,
      ));
    } catch {
      return response.status(500).type('html').send(paymentResultPage('Unable to check payment', 'Please contact IPT One with your order reference.', 'Unknown'));
    }
  });

  return router;
}

export function createAdminPayFastPaymentsRouter(pool: Pool, fetcher: typeof fetch = fetch) {
  const router = Router();
  router.use(requireAdmin);
  router.get('/:reference', async (request: Request, response: Response) => {
    const reference = typeof request.params.reference === 'string' ? request.params.reference : '';
    if (!/^IPT-\d{4}-\d{6,}$/.test(reference)) return response.status(400).json({ error: 'Invalid order reference.' });
    try {
      const result = await pool.query(
        `SELECT
           attempt.id,
           attempt.order_reference AS reference,
           attempt.merchant_mode AS mode,
           attempt.payment_frequency AS "paymentFrequency",
           attempt.amount_due_now_cents AS "amountDueNowCents",
           attempt.monthly_recurring_cents AS "monthlyRecurringCents",
           attempt.status,
            (
              attempt.subscription_token IS NOT NULL
              AND cancellation.latest_status IS DISTINCT FROM 'cancelled'
            ) AS "subscriptionActive",
            cancellation.latest_status AS "cancellationStatus",
            cancellation.history AS "cancellationHistory",
           attempt.last_payment_at AS "lastPaymentAt",
           attempt.created_at AS "createdAt",
            transaction_history.transactions
          FROM payfast_payment_attempts attempt
          LEFT JOIN LATERAL (
            SELECT COALESCE(
              json_agg(
               json_build_object(
                 'paymentId', transaction.payfast_payment_id,
                 'status', transaction.payment_status,
                 'amountCents', transaction.amount_gross_cents,
                 'receivedAt', transaction.received_at
               )
               ORDER BY transaction.received_at DESC
              ),
              '[]'::json
            ) AS transactions
            FROM payfast_payment_transactions transaction
            WHERE transaction.attempt_id = attempt.id
          ) transaction_history ON TRUE
          LEFT JOIN LATERAL (
            SELECT
              (array_agg(cancellation_event.status ORDER BY cancellation_event.id DESC))[1] AS latest_status,
              COALESCE(
                jsonb_agg(
                  jsonb_build_object(
                    'id', cancellation_event.id,
                    'status', cancellation_event.status,
                    'requestedAt', cancellation_event.requested_at,
                    'completedAt', cancellation_event.completed_at,
                    'message', cancellation_event.result_message
                  )
                  ORDER BY cancellation_event.id DESC
                ),
                '[]'::jsonb
              ) AS history
            FROM payfast_subscription_cancellations cancellation_event
            WHERE cancellation_event.attempt_id = attempt.id
          ) cancellation ON TRUE
         WHERE attempt.order_reference = $1
         ORDER BY attempt.created_at DESC`,
        [reference],
      );
      return response.json({
        payments: result.rows.map((row) => ({
          ...row,
          amountDueNow: formatRand(Number(row.amountDueNowCents)),
          monthlyRecurring: formatRand(Number(row.monthlyRecurringCents)),
        })),
      });
    } catch {
      return response.status(500).json({ error: 'Unable to load PayFast payment records.' });
    }
  });

  router.post('/:reference/:attemptId/cancel', async (request: Request, response: Response) => {
    const reference = typeof request.params.reference === 'string' ? request.params.reference : '';
    const attemptId = typeof request.params.attemptId === 'string' ? request.params.attemptId : '';
    if (!/^IPT-\d{4}-\d{6,}$/.test(reference) || !/^[0-9a-f-]{36}$/i.test(attemptId)) {
      return response.status(400).json({ error: 'Invalid order reference or payment attempt.' });
    }

    let config: PayFastConfig | null;
    try {
      config = await getStoredPayFastConfig(pool);
    } catch {
      return response.status(503).json({ error: 'PayFast settings are unavailable. No cancellation was requested.' });
    }
    if (!config?.passphrase) {
      return response.status(503).json({ error: 'Save PayFast credentials and a passphrase in Admin Settings before cancelling subscriptions.' });
    }

    const client = await pool.connect();
    let transactionOpen = false;
    let subscriptionToken = '';
    let merchantMode: 'sandbox' | 'live' = 'sandbox';
    let cancellationId: string | null = null;
    try {
      await client.query('BEGIN');
      transactionOpen = true;
      const attemptResult = await client.query<{
        subscription_token: string | null;
        merchant_mode: 'sandbox' | 'live';
        payment_frequency: string;
        monthly_recurring_cents: number;
      }>(
        `SELECT subscription_token, merchant_mode, payment_frequency, monthly_recurring_cents
         FROM payfast_payment_attempts
         WHERE id = $1 AND order_reference = $2
         FOR UPDATE`,
        [attemptId, reference],
      );
      const attempt = attemptResult.rows[0];
      if (!attempt) {
        await client.query('ROLLBACK');
        transactionOpen = false;
        return response.status(404).json({ error: 'PayFast payment attempt not found.' });
      }
      if (!attempt.subscription_token
        || attempt.payment_frequency !== 'monthly'
        || Number(attempt.monthly_recurring_cents) <= 0) {
        await client.query('ROLLBACK');
        transactionOpen = false;
        return response.status(409).json({ error: 'This payment has no active monthly PayFast subscription to cancel.' });
      }

      const latestCancellation = await client.query<{
        id: string;
        status: 'pending' | 'cancelled' | 'failed';
        requested_at: string;
        completed_at: string | null;
      }>(
        `SELECT id, status, requested_at, completed_at
         FROM payfast_subscription_cancellations
         WHERE attempt_id = $1
         ORDER BY id DESC
         LIMIT 1`,
        [attemptId],
      );
      const latest = latestCancellation.rows[0];
      if (latest?.status === 'cancelled') {
        await client.query('COMMIT');
        transactionOpen = false;
        return response.json({
          status: 'cancelled',
          alreadyCancelled: true,
          message: 'This subscription is already recorded as cancelled.',
          completedAt: latest.completed_at || latest.requested_at,
        });
      }
      if (latest?.status === 'pending') {
        const requestedAt = new Date(latest.requested_at).getTime();
        const isStale = Number.isFinite(requestedAt) && Date.now() - requestedAt > 120_000;
        if (!isStale) {
          await client.query('COMMIT');
          transactionOpen = false;
          return response.status(409).json({ error: 'A cancellation request is already being processed. Refresh the payment history shortly.' });
        }
        await client.query(
          `UPDATE payfast_subscription_cancellations
           SET status = 'failed',
               completed_at = NOW(),
               result_message = 'The previous request did not finish. Check PayFast before retrying.'
           WHERE id = $1 AND status = 'pending'`,
          [latest.id],
        );
      }

      subscriptionToken = attempt.subscription_token;
      merchantMode = attempt.merchant_mode;
      const adminId = (request as AuthRequest).authUser?.id || null;
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO payfast_subscription_cancellations (attempt_id, requested_by)
         VALUES ($1, $2)
         RETURNING id`,
        [attemptId, adminId],
      );
      cancellationId = inserted.rows[0]?.id || null;
      if (!cancellationId) throw new Error('Cancellation audit row was not created.');
      await client.query('COMMIT');
      transactionOpen = false;
    } catch {
      if (transactionOpen) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // Preserve the safe route response if the transaction already closed.
        }
      }
      return response.status(500).json({ error: 'Unable to start the PayFast cancellation request.' });
    } finally {
      client.release();
    }

    if (!cancellationId) {
      return response.status(500).json({ error: 'Unable to start the PayFast cancellation request.' });
    }

    const finishCancellation = async (
      status: 'cancelled' | 'failed',
      message: string,
      providerStatusCode: number | null,
    ) => {
      const result = await pool.query(
        `UPDATE payfast_subscription_cancellations
         SET status = $2,
             completed_at = NOW(),
             result_message = $3,
             provider_status_code = $4
         WHERE id = $1
         RETURNING completed_at`,
        [cancellationId, status, message, providerStatusCode],
      );
      return result.rows[0]?.completed_at || null;
    };

    try {
      const lookup = await requestPayFastSubscriptionApi(
        fetcher,
        config,
        merchantMode,
        subscriptionToken,
        'fetch',
      );
      const subscriptionResponse = lookup.payload?.data?.response;
      const subscription = subscriptionResponse && typeof subscriptionResponse === 'object'
        ? subscriptionResponse
        : null;
      if (!lookup.response.ok || lookup.payload?.status !== 'success' || !subscription) {
        const message = 'PayFast could not confirm the subscription status. No cancellation was requested.';
        const completedAt = await finishCancellation('failed', message, lookup.response.status);
        return response.status(502).json({ error: message, status: 'failed', completedAt });
      }

      if (subscription.status_text?.toUpperCase() === 'CANCELLED') {
        const message = 'PayFast already lists this subscription as cancelled; the payment history is now updated.';
        const completedAt = await finishCancellation('cancelled', message, lookup.response.status);
        return response.json({ status: 'cancelled', alreadyCancelled: true, message, completedAt });
      }

      const cancellation = await requestPayFastSubscriptionApi(
        fetcher,
        config,
        merchantMode,
        subscriptionToken,
        'cancel',
      );
      const providerConfirmed = cancellation.response.ok
        && cancellation.payload?.status === 'success'
        && cancellation.payload.data?.response === true;
      if (!providerConfirmed) {
        const message = `PayFast did not confirm cancellation (HTTP ${cancellation.response.status}). Check the subscription in PayFast before retrying.`;
        const completedAt = await finishCancellation('failed', message, cancellation.response.status);
        return response.status(502).json({ error: message, status: 'failed', completedAt });
      }

      const message = 'PayFast confirmed that recurring billing was cancelled.';
      const completedAt = await finishCancellation('cancelled', message, cancellation.response.status);
      return response.json({ status: 'cancelled', alreadyCancelled: false, message, completedAt });
    } catch {
      const message = 'PayFast did not confirm the cancellation outcome. Check the subscription in PayFast before retrying.';
      try {
        const completedAt = await finishCancellation('failed', message, null);
        return response.status(502).json({ error: message, status: 'failed', completedAt });
      } catch {
        return response.status(500).json({ error: 'The cancellation outcome could not be recorded. Check PayFast before retrying.' });
      }
    }
  });
  return router;
}
