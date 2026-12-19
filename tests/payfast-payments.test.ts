import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import type { Pool, PoolClient } from 'pg';
import test from 'node:test';
import { blockCrossOriginApiMutations, protectApiAccess } from '../server/apiSecurity';
import {
  buildPayFastEmailOptionHtml,
  createPayFastPaymentLinkToken,
  createPayFastSignature,
  createPayFastPaymentsRouter,
} from '../server/payfastPayments';
import { encryptPayFastSettings, type PayFastConfig } from '../server/payfastSettings';

const reference = 'IPT-2026-000123';
const config: PayFastConfig = {
  merchantId: '10000100',
  merchantKey: 'sandbox-merchant-key',
  passphrase: 'sandbox-passphrase',
  mode: 'sandbox',
};

const storedOrderFields = {
  _price_verified: 'server-v1',
  _order_form_key: 'landline-numbers',
  name: 'Alex Example',
  email: 'alex@example.test',
  phone: '0105550100',
  number_setup_type: 'new',
  area_code: '010',
  numberRental: 'Monthly Line Rental - R49 Per Month',
  minuteBundle: '250 minutes - R99 per month',
};

const buildServer = (
  pool: Pool,
  fetcher: typeof fetch = async () => new Response('VALID', { status: 200 }),
) => {
  const app = express();
  app.use('/api', blockCrossOriginApiMutations);
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use('/api', protectApiAccess);
  app.use('/api/payfast', createPayFastPaymentsRouter(pool, fetcher));
  return app;
};

const listen = async (app: express.Express) => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return { server, origin: `http://127.0.0.1:${address.port}` };
};

const createSettingsPool = (overrides: {
  connect?: () => Promise<PoolClient>;
  orderFields?: Record<string, string>;
  orderFormKey?: string;
} = {}) => ({
  query: async (sql: string) => {
    if (sql.includes('SELECT encrypted_payload FROM payfast_settings')) {
      return { rows: [{ encrypted_payload: encryptPayFastSettings(config) }], rowCount: 1 };
    }
    if (sql.includes('FROM customer_applications ca')) {
      return {
        rows: [{
          id: '123',
          form_key: overrides.orderFormKey || 'landline-numbers',
          submitted_at: '2026-01-01T00:00:00.000Z',
          fields: overrides.orderFields || storedOrderFields,
        }],
        rowCount: 1,
      };
    }
    throw new Error(`Unexpected pool query: ${sql}`);
  },
  connect: overrides.connect,
}) as unknown as Pool;

test('customer payment link opens a signed sandbox subscription with server-calculated amounts', async () => {
  process.env.SESSION_SECRET = 'payfast-link-test-secret';
  let attemptId = '';
  const pool = createSettingsPool({
    connect: async () => ({
      query: async (sql: string, values: unknown[] = []) => {
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [], rowCount: 0 };
        if (sql.includes('SELECT order_reference') && sql.includes('FOR UPDATE')) return { rows: [{ order_reference: reference }], rowCount: 1 };
        if (sql.includes('FROM payfast_payment_attempts') && sql.includes('ORDER BY created_at DESC')) return { rows: [], rowCount: 0 };
        if (sql.includes('INSERT INTO payfast_payment_attempts')) {
          attemptId = String(values[0]);
          return { rows: [], rowCount: 1 };
        }
        if (sql.includes('SELECT transaction_id FROM payfast_payment_attempts')) {
          return { rows: [{ transaction_id: attemptId }], rowCount: 1 };
        }
        throw new Error(`Unexpected client query: ${sql}`);
      },
      release: () => undefined,
    } as unknown as PoolClient),
  });
  const { server, origin } = await listen(buildServer(pool));
  try {
    const token = createPayFastPaymentLinkToken(reference);
    const response = await fetch(`${origin}/api/payfast/checkout?reference=${reference}&token=${token}`);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /sandbox\.payfast\.co\.za\/eng\/process/);
    assert.match(html, /name="subscription_type" value="1"/);
    assert.match(html, /name="frequency" value="3"/);
    assert.match(html, /name="cycles" value="0"/);
    assert.match(html, /name="amount" value="148\.00"/);
    assert.match(html, /name="recurring_amount" value="148\.00"/);
    assert.match(html, /https:\/\/iptone\.co\.za\/api\/payfast\/itn/);
    const signature = html.match(/name="signature" value="([a-f0-9]+)"/)?.[1];
    assert.ok(signature);
    assert.doesNotMatch(html, /sandbox-passphrase/);
    const formEntries = [...html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)];
    const params = Object.fromEntries(formEntries.map(([, key, value]) => [
      key,
      value.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>'),
    ]));
    const unsignedParams = { ...params };
    delete unsignedParams.signature;
    assert.equal(signature, createPayFastSignature(unsignedParams, config.passphrase));
  } finally {
    server.close();
    await once(server, 'close');
  }
});

test('PayFast collects the full initial amount before its lower monthly recurring amount', async () => {
  process.env.SESSION_SECRET = 'payfast-initial-and-recurring-test-secret';
  const orderFields = {
    _price_verified: 'server-v1',
    _order_form_key: 'number-porting',
    name: 'Alex Example',
    email: 'alex@example.test',
    phone: '0105550100',
    number_setup_type: 'port',
    ported_numbers: '0105550123\n0115550124\n0125550125',
    line_rental_frequency: 'monthly',
    minute_bundle: '250 minutes - R99 per month',
  };
  let attemptId = '';
  const pool = createSettingsPool({
    orderFields,
    orderFormKey: 'number-porting',
    connect: async () => ({
      query: async (sql: string, values: unknown[] = []) => {
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [], rowCount: 0 };
        if (sql.includes('SELECT order_reference') && sql.includes('FOR UPDATE')) return { rows: [{ order_reference: reference }], rowCount: 1 };
        if (sql.includes('FROM payfast_payment_attempts') && sql.includes('ORDER BY created_at DESC')) return { rows: [], rowCount: 0 };
        if (sql.includes('INSERT INTO payfast_payment_attempts')) {
          attemptId = String(values[0]);
          assert.equal(values[5], 69600);
          assert.equal(values[6], 24600);
          return { rows: [], rowCount: 1 };
        }
        if (sql.includes('SELECT transaction_id FROM payfast_payment_attempts')) {
          return { rows: [{ transaction_id: attemptId }], rowCount: 1 };
        }
        throw new Error(`Unexpected client query: ${sql}`);
      },
      release: () => undefined,
    } as unknown as PoolClient),
  });
  const { server, origin } = await listen(buildServer(pool));
  try {
    const checkout = await fetch(`${origin}/api/payfast/checkout?reference=${reference}&token=${createPayFastPaymentLinkToken(reference)}`);
    assert.equal(checkout.status, 200);
    const checkoutHtml = await checkout.text();
    assert.match(checkoutHtml, /name="amount" value="696\.00"/);
    assert.match(checkoutHtml, /name="recurring_amount" value="246\.00"/);
    assert.match(checkoutHtml, /Initial payment due now:<\/strong> R696\.00/);
    assert.match(checkoutHtml, /Automatic monthly payment after the first payment succeeds:<\/strong> R246\.00/);

    const settingsPool = createSettingsPool();
    const emailHtml = await buildPayFastEmailOptionHtml(
      settingsPool,
      reference,
      'number-porting',
      orderFields,
    );
    assert.match(emailHtml, /Initial payment due now: R696\.00/);
    assert.match(emailHtml, /automatically collect R246\.00 monthly/);
  } finally {
    server.close();
    await once(server, 'close');
  }
});

test('completed-application email offers PayFast only for a verified supported monthly price', async () => {
  process.env.SESSION_SECRET = 'payfast-email-option-test-secret';
  const pool = {
    query: async () => ({
      rows: [{ encrypted_payload: encryptPayFastSettings(config) }],
      rowCount: 1,
    }),
  } as unknown as Pool;
  const html = await buildPayFastEmailOptionHtml(
    pool,
    reference,
    'landline-numbers',
    storedOrderFields,
  );
  assert.match(html, /Pay online with PayFast/);
  assert.match(html, /Initial payment due now: R148\.00\. After the first payment succeeds, PayFast will automatically collect R148\.00 monthly\./);
  assert.match(html, /\/api\/payfast\/checkout\?reference=IPT-2026-000123/);

  const noPassphrasePool = {
    query: async () => ({
      rows: [{ encrypted_payload: encryptPayFastSettings({ ...config, passphrase: '' }) }],
      rowCount: 1,
    }),
  } as unknown as Pool;
  const monthlyWithoutPassphrase = await buildPayFastEmailOptionHtml(
    noPassphrasePool,
    reference,
    'landline-numbers',
    storedOrderFields,
  );
  assert.match(monthlyWithoutPassphrase, /PayFast is not available for this billing combination/);
  assert.doesNotMatch(monthlyWithoutPassphrase, /Pay with PayFast/);
  const annualRental = await buildPayFastEmailOptionHtml(
    pool,
    reference,
    'landline-numbers',
    { ...storedOrderFields, numberRental: 'Yearly Line Rental - R199 Per Year' },
  );
  assert.match(annualRental, /PayFast is not available for this billing combination/);
});

test('PayFast ITN accepts a valid provider-confirmed callback from a foreign origin', async () => {
  process.env.SESSION_SECRET = 'payfast-itn-test-secret';
  const saved: string[] = [];
  const savedPaymentIds = new Set<string>();
  let attemptStatus = 'pending';
  const pool = createSettingsPool({
    connect: async () => ({
      query: async (sql: string, values: unknown[] = []) => {
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [], rowCount: 0 };
        if (sql.includes('FROM payfast_payment_attempts') && sql.includes('subscription_token')) {
          return {
            rows: [{
              id: 'attempt-123',
              order_reference: reference,
              status: attemptStatus,
              amount_due_now_cents: 69600,
              monthly_recurring_cents: 24600,
              transaction_id: 'attempt-123',
            }],
            rowCount: 1,
          };
        }
        if (sql.includes('INSERT INTO payfast_payment_transactions')) {
          const paymentId = String(values[1]);
          if (savedPaymentIds.has(paymentId)) return { rows: [], rowCount: 0 };
          savedPaymentIds.add(paymentId);
          saved.push(paymentId);
          return { rows: [{ id: 1 }], rowCount: 1 };
        }
        if (sql.includes('UPDATE payfast_payment_attempts')) {
          assert.equal(values[1], true);
          assert.equal(values[2], 'COMPLETE');
          assert.equal(values[3], 'subscription-token-example');
          attemptStatus = 'complete';
          return { rows: [], rowCount: 1 };
        }
        if (sql.includes('SELECT id, attempt_id') && sql.includes('FROM payfast_payment_transactions')) {
          const paymentId = String(values[0]);
          return savedPaymentIds.has(paymentId)
            ? { rows: [{ id: '1', attempt_id: 'attempt-123' }], rowCount: 1 }
            : { rows: [], rowCount: 0 };
        }
        throw new Error(`Unexpected client query: ${sql}`);
      },
      release: () => undefined,
    } as unknown as PoolClient),
  });
  let validationUrl = '';
  const { server, origin } = await listen(buildServer(pool, async (input, init) => {
    validationUrl = String(input);
    assert.equal(init?.method, 'POST');
    return new Response('VALID', { status: 200 });
  }));
  try {
    const fields: Record<string, string> = {
      merchant_id: config.merchantId,
      m_payment_id: 'attempt-123',
      pf_payment_id: 'pf-transaction-456',
      payment_status: 'COMPLETE',
      amount_gross: '696.00',
      currency: 'ZAR',
      custom_str1: reference,
      token: 'subscription-token-example',
    };
    fields.signature = createPayFastSignature(fields, config.passphrase);
    const response = await fetch(`${origin}/api/payfast/itn`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: 'https://third-party.example',
      },
      body: new URLSearchParams(fields),
    });
    assert.equal(response.status, 200);
    assert.equal(await response.text(), 'OK');
    assert.equal(validationUrl, 'https://sandbox.payfast.co.za/eng/query/validate');
    assert.deepEqual(saved, ['pf-transaction-456']);

    const replay = await fetch(`${origin}/api/payfast/itn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(fields),
    });
    assert.equal(replay.status, 200);
    assert.deepEqual(saved, ['pf-transaction-456']);

    const recurringPayment = { ...fields, pf_payment_id: 'pf-transaction-789', amount_gross: '246.00' };
    recurringPayment.signature = createPayFastSignature(recurringPayment, config.passphrase);
    const recurringResponse = await fetch(`${origin}/api/payfast/itn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(recurringPayment),
    });
    assert.equal(recurringResponse.status, 200);
    assert.deepEqual(saved, ['pf-transaction-456', 'pf-transaction-789']);

    const mismatchedAmount = { ...fields, pf_payment_id: 'pf-transaction-wrong', amount_gross: '247.00' };
    mismatchedAmount.signature = createPayFastSignature(mismatchedAmount, config.passphrase);
    const wrongAmountResponse = await fetch(`${origin}/api/payfast/itn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(mismatchedAmount),
    });
    assert.equal(wrongAmountResponse.status, 400);
    assert.deepEqual(saved, ['pf-transaction-456', 'pf-transaction-789']);

    const mismatchedReference = { ...fields, custom_str1: 'IPT-2026-000999' };
    mismatchedReference.signature = createPayFastSignature(mismatchedReference, config.passphrase);
    const wrongReferenceResponse = await fetch(`${origin}/api/payfast/itn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(mismatchedReference),
    });
    assert.equal(wrongReferenceResponse.status, 400);
    assert.deepEqual(saved, ['pf-transaction-456', 'pf-transaction-789']);
  } finally {
    server.close();
    await once(server, 'close');
  }
});

test('PayFast rejects an invalid signature before contacting the validation endpoint', async () => {
  process.env.SESSION_SECRET = 'payfast-invalid-signature-test';
  const pool = createSettingsPool();
  let providerValidationCalled = false;
  const { server, origin } = await listen(buildServer(pool, async () => {
    providerValidationCalled = true;
    return new Response('VALID', { status: 200 });
  }));
  try {
    const response = await fetch(`${origin}/api/payfast/itn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        merchant_id: config.merchantId,
        payment_status: 'COMPLETE',
        pf_payment_id: 'bad-signature',
        currency: 'ZAR',
        signature: '0'.repeat(32),
      }),
    });
    assert.equal(response.status, 403);
    assert.equal(providerValidationCalled, false);
  } finally {
    server.close();
    await once(server, 'close');
  }
});
