import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';
import type { Pool, PoolClient } from 'pg';
import test from 'node:test';
import { blockCrossOriginApiMutations, protectApiAccess } from '../server/apiSecurity';
import { createAdminPayFastPaymentsRouter } from '../server/payfastPayments';
import type { AuthRequest } from '../server/auth';
import { encryptPayFastSettings, type PayFastConfig } from '../server/payfastSettings';

const reference = 'IPT-2026-000123';
const attemptId = 'c0a80101-0000-4000-8000-000000000001';
const subscriptionToken = 'a3b3ae55-55fe-269b-fa00-b647310d760f';
const config: PayFastConfig = {
  merchantId: '10000100',
  merchantKey: 'sandbox-merchant-key',
  passphrase: 'sandbox-passphrase',
  mode: 'sandbox',
};

type Cancellation = {
  id: string;
  status: 'pending' | 'cancelled' | 'failed';
  requested_at: string;
  completed_at: string | null;
  result_message: string | null;
};

const createAdminServer = (
  initialCancellation: Cancellation | null = null,
  fetcher: typeof fetch = async () => new Response('{}'),
  isAdmin = true,
  attemptOverrides: Partial<{
    subscription_token: string | null;
    merchant_mode: 'sandbox' | 'live';
    payment_frequency: string;
    monthly_recurring_cents: number;
  }> = {},
) => {
  const cancellations = initialCancellation ? [{ ...initialCancellation }] : [];
  const fixedTime = '2026-12-19T12:00:00.000Z';
  let nextId = Math.max(0, ...cancellations.map((row) => Number(row.id))) + 1;
  const attempt = {
    subscription_token: subscriptionToken,
    merchant_mode: 'sandbox' as const,
    payment_frequency: 'monthly',
    monthly_recurring_cents: 5000,
    ...attemptOverrides,
  };
  const pool = {
    query: async (sql: string, values: unknown[] = []) => {
      if (sql.includes('SELECT encrypted_payload FROM payfast_settings')) {
        return { rows: [{ encrypted_payload: encryptPayFastSettings(config) }], rowCount: 1 };
      }
      if (sql.includes('UPDATE payfast_subscription_cancellations')) {
        const cancellation = cancellations.find((row) => row.id === String(values[0]));
        if (cancellation) {
          cancellation.status = values[1] as Cancellation['status'];
          cancellation.result_message = String(values[2]);
          cancellation.completed_at = fixedTime;
        }
        return { rows: [{ completed_at: fixedTime }], rowCount: 1 };
      }
      if (sql.includes('FROM payfast_payment_attempts attempt')) {
        return {
          rows: [{
            id: attemptId,
            reference,
            mode: 'sandbox',
            paymentFrequency: 'monthly',
            amountDueNowCents: 10000,
            monthlyRecurringCents: 5000,
            status: 'complete',
            subscriptionActive: !cancellations.some((row) => row.status === 'cancelled'),
            cancellationStatus: cancellations.at(-1)?.status || null,
            cancellationHistory: cancellations.map((row) => ({
              id: row.id,
              status: row.status,
              requestedAt: row.requested_at,
              completedAt: row.completed_at,
              message: row.result_message,
            })).reverse(),
            lastPaymentAt: fixedTime,
            createdAt: fixedTime,
            transactions: [],
          }],
          rowCount: 1,
        };
      }
      throw new Error(`Unexpected pool query: ${sql}`);
    },
    connect: async () => ({
      query: async (sql: string, values: unknown[] = []) => {
        if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql)) return { rows: [], rowCount: 0 };
        if (sql.includes('FROM payfast_payment_attempts') && sql.includes('FOR UPDATE')) {
          return { rows: [{ ...attempt }], rowCount: 1 };
        }
        if (sql.includes('FROM payfast_subscription_cancellations')) {
          return { rows: cancellations.length > 0 ? [{ ...cancellations.at(-1)! }] : [], rowCount: cancellations.length > 0 ? 1 : 0 };
        }
        if (sql.includes('INSERT INTO payfast_subscription_cancellations')) {
          const row: Cancellation = {
            id: String(nextId++),
            status: 'pending',
            requested_at: fixedTime,
            completed_at: null,
            result_message: null,
          };
          cancellations.push(row);
          return { rows: [{ id: row.id }], rowCount: 1 };
        }
        if (sql.includes('UPDATE payfast_subscription_cancellations')) {
          const row = cancellations.find((item) => item.id === String(values[0]));
          if (row) {
            row.status = 'failed';
            row.completed_at = fixedTime;
            row.result_message = String(values[1]);
          }
          return { rows: [], rowCount: row ? 1 : 0 };
        }
        throw new Error(`Unexpected client query: ${sql}`);
      },
      release: () => undefined,
    } as unknown as PoolClient),
  } as unknown as Pool;

  const app = express();
  if (isAdmin) {
    app.use((request, _response, next) => {
      (request as AuthRequest).authUser = {
        id: 'admin-user-id',
        email: 'admin@example.test',
        first_name: 'Admin',
        last_name: 'User',
        whatsapp_number: '',
        role: 'admin',
        is_active: true,
        email_verified_at: fixedTime,
      };
      next();
    });
  }
  app.use('/api', blockCrossOriginApiMutations);
  app.use('/api', protectApiAccess);
  app.use('/api/admin/payfast-payments', createAdminPayFastPaymentsRouter(pool, fetcher));

  const server = app.listen(0, '127.0.0.1');
  return {
    app,
    server,
    cancellations,
    ready: once(server, 'listening').then(() => {
      const address = server.address();
      assert.ok(address && typeof address === 'object');
      return `http://127.0.0.1:${address.port}`;
    }),
  };
};

const apiSignature = (timestamp: string) => {
  const values = {
    'merchant-id': config.merchantId,
    passphrase: config.passphrase,
    timestamp,
    version: 'v1',
  };
  const string = Object.entries(values)
    .sort(([first], [second]) => first.localeCompare(second))
    .map(([key, value]) => `${key}=${encodeURIComponent(value).replace(/%20/g, '+')}`)
    .join('&');
  return createHash('md5').update(string).digest('hex');
};

const responseJson = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('admin cancellation uses the signed PayFast API and records its confirmed result', async () => {
  process.env.SESSION_SECRET = 'payfast-cancellation-test-secret';
  const requests: Array<{ url: string; method: string; signature: string; timestamp: string }> = [];
  const fetcher: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    requests.push({
      url: String(input),
      method: String(init?.method),
      signature: headers.get('signature') || '',
      timestamp: headers.get('timestamp') || '',
    });
    return String(init?.method) === 'GET'
      ? responseJson({ code: 200, status: 'success', data: { response: { status: 1, status_text: 'ACTIVE' } } })
      : responseJson({ code: 200, status: 'success', data: { response: true } });
  };
  const testServer = createAdminServer(null, fetcher);
  try {
    const origin = await testServer.ready;
    const result = await fetch(`${origin}/api/admin/payfast-payments/${reference}/${attemptId}/cancel`, { method: 'POST' });
    assert.equal(result.status, 200);
    const payload = await result.json() as { status: string; message: string; completedAt: string };
    assert.equal(payload.status, 'cancelled');
    assert.match(payload.message, /PayFast confirmed/);
    assert.ok(payload.completedAt);

    assert.equal(requests.length, 2);
    assert.equal(requests[0].method, 'GET');
    assert.equal(requests[0].url, `https://api.payfast.co.za/subscriptions/${subscriptionToken}/fetch?testing=true`);
    assert.equal(requests[1].method, 'PUT');
    assert.equal(requests[1].url, `https://api.payfast.co.za/subscriptions/${subscriptionToken}/cancel?testing=true`);
    for (const request of requests) {
      assert.equal(request.signature, apiSignature(request.timestamp));
    }
    assert.equal(testServer.cancellations[0].status, 'cancelled');
    assert.equal(testServer.cancellations[0].completed_at, '2026-12-19T12:00:00.000Z');

    const historyResponse = await fetch(`${origin}/api/admin/payfast-payments/${reference}`);
    assert.equal(historyResponse.status, 200);
    const history = await historyResponse.json() as { payments: Array<{ subscriptionActive: boolean; cancellationStatus: string; cancellationHistory: Array<{ completedAt: string }> }> };
    assert.equal(history.payments[0].subscriptionActive, false);
    assert.equal(history.payments[0].cancellationStatus, 'cancelled');
    assert.ok(history.payments[0].cancellationHistory[0].completedAt);

    const repeated = await fetch(`${origin}/api/admin/payfast-payments/${reference}/${attemptId}/cancel`, { method: 'POST' });
    assert.equal(repeated.status, 200);
    assert.equal(requests.length, 2);
  } finally {
    testServer.server.close();
  }
});

test('retry checks PayFast first and records an externally completed cancellation without repeating it', async () => {
  process.env.SESSION_SECRET = 'payfast-cancellation-retry-secret';
  let providerRequests = 0;
  const fetcher: typeof fetch = async () => {
    providerRequests += 1;
    return responseJson({ code: 200, status: 'success', data: { response: { status_text: 'CANCELLED' } } });
  };
  const testServer = createAdminServer({
    id: '1',
    status: 'failed',
    requested_at: '2026-12-19T11:59:00.000Z',
    completed_at: '2026-12-19T11:59:30.000Z',
    result_message: 'The previous provider response timed out.',
  }, fetcher);
  try {
    const origin = await testServer.ready;
    const result = await fetch(`${origin}/api/admin/payfast-payments/${reference}/${attemptId}/cancel`, { method: 'POST' });
    assert.equal(result.status, 200);
    const payload = await result.json() as { status: string; alreadyCancelled: boolean };
    assert.equal(payload.status, 'cancelled');
    assert.equal(payload.alreadyCancelled, true);
    assert.equal(providerRequests, 1);
    assert.equal(testServer.cancellations.at(-1)?.status, 'cancelled');
  } finally {
    testServer.server.close();
  }
});

test('a provider cancellation failure is recorded, reported, and allows a safe retry', async () => {
  process.env.SESSION_SECRET = 'payfast-cancellation-provider-failure-secret';
  let cancelRequests = 0;
  const fetcher: typeof fetch = async (_input, init) => {
    if (init?.method === 'PUT') {
      cancelRequests += 1;
      return responseJson({ code: 400, status: 'failed', data: { response: false, message: 'private provider detail' } }, 400);
    }
    return responseJson({ code: 200, status: 'success', data: { response: { status_text: 'ACTIVE' } } });
  };
  const testServer = createAdminServer(null, fetcher);
  try {
    const origin = await testServer.ready;
    const first = await fetch(`${origin}/api/admin/payfast-payments/${reference}/${attemptId}/cancel`, { method: 'POST' });
    assert.equal(first.status, 502);
    const firstBody = await first.json() as { error: string };
    assert.match(firstBody.error, /did not confirm cancellation/);
    assert.doesNotMatch(firstBody.error, /private provider detail/);
    assert.equal(testServer.cancellations[0].status, 'failed');

    const retry = await fetch(`${origin}/api/admin/payfast-payments/${reference}/${attemptId}/cancel`, { method: 'POST' });
    assert.equal(retry.status, 502);
    assert.equal(cancelRequests, 2);
    assert.equal(testServer.cancellations.length, 2);
    assert.equal(testServer.cancellations.at(-1)?.status, 'failed');
  } finally {
    testServer.server.close();
  }
});

test('pending, missing-token, malformed, and unauthenticated cancellation requests do not contact PayFast', async () => {
  process.env.SESSION_SECRET = 'payfast-cancellation-guard-secret';
  let providerRequests = 0;
  const fetcher: typeof fetch = async () => {
    providerRequests += 1;
    return responseJson({ code: 200, status: 'success', data: { response: true } });
  };
  const pendingServer = createAdminServer({
    id: '1',
    status: 'pending',
    requested_at: '2026-12-19T11:59:59.000Z',
    completed_at: null,
    result_message: null,
  }, fetcher);
  const unauthenticatedServer = createAdminServer(null, fetcher, false);
  const missingTokenServer = createAdminServer(null, fetcher, true, { subscription_token: null });
  try {
    const pendingOrigin = await pendingServer.ready;
    const pending = await fetch(`${pendingOrigin}/api/admin/payfast-payments/${reference}/${attemptId}/cancel`, { method: 'POST' });
    assert.equal(pending.status, 409);

    const missing = await fetch(`${pendingOrigin}/api/admin/payfast-payments/${reference}/invalid/cancel`, { method: 'POST' });
    assert.equal(missing.status, 400);

    const missingTokenOrigin = await missingTokenServer.ready;
    const missingToken = await fetch(`${missingTokenOrigin}/api/admin/payfast-payments/${reference}/${attemptId}/cancel`, { method: 'POST' });
    assert.equal(missingToken.status, 409);

    const unauthenticatedOrigin = await unauthenticatedServer.ready;
    const unauthenticated = await fetch(`${unauthenticatedOrigin}/api/admin/payfast-payments/${reference}/${attemptId}/cancel`, { method: 'POST' });
    assert.equal(unauthenticated.status, 401);
    assert.equal(providerRequests, 0);
  } finally {
    pendingServer.server.close();
    unauthenticatedServer.server.close();
    missingTokenServer.server.close();
  }
});
