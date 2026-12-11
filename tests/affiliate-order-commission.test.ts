import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import type { Pool } from 'pg';
import test from 'node:test';
import type { AuthRequest } from '../server/auth';
import { createAdminReferralCommissionRouter } from '../server/referralCommissions';

type Attribution = {
  id: number;
  order_submission_id: number;
  profile_id: number;
  affiliate_name: string;
  customer_name: string;
  order_reference: string;
  service_path: string;
  status: 'pending' | 'confirmed' | 'rejected';
  commission_id: number | null;
  sale_amount_cents: number | null;
};

const makePool = (commissionRate = '6.5') => {
  const attribution: Attribution = {
    id: 91,
    order_submission_id: 321,
    profile_id: 14,
    affiliate_name: 'Verified Affiliate',
    customer_name: 'Alex Customer',
    order_reference: 'IPT-2026-000321',
    service_path: '/services/landline-numbers',
    status: 'pending',
    commission_id: null,
    sale_amount_cents: null,
  };
  const commissions: Record<string, unknown>[] = [];
  const queries: string[] = [];
  const pool = {
    query: async (sql: string) => {
      queries.push(sql);
      if (sql.includes('FROM referral_order_attributions a')) {
        return { rows: attribution.status === 'pending' ? [{
          id: String(attribution.id),
          customerName: attribution.customer_name,
          orderReference: attribution.order_reference,
        }] : [], rowCount: attribution.status === 'pending' ? 1 : 0 };
      }
      if (sql.includes('FROM referral_profiles p') && sql.includes('outstanding_cents')) {
        return {
          rows: [{
            id: 14,
            referral_code: 'IPT-REAL-14',
            display_name: 'Verified Affiliate',
            email: 'verified@example.test',
            commission_percent: commissionRate,
            is_active: true,
            clicks: 4,
            leads: 2,
            outstanding_cents: commissions.reduce((total, row) => total + Number(row.amount_cents), 0),
            paid_cents: 0,
          }],
          rowCount: 1,
        };
      }
      if (sql.includes('FROM referral_commissions c JOIN referral_profiles p')) {
        return { rows: commissions.map((row) => ({ ...row })), rowCount: commissions.length };
      }
      if (sql.includes('UPDATE referral_order_attributions') && sql.includes("SET status = 'rejected'")) {
        attribution.status = 'rejected';
        return { rows: [{ id: attribution.id }], rowCount: 1 };
      }
      throw new Error(`Unexpected pool query: ${sql}`);
    },
    connect: async () => ({
      query: async (sql: string, values: unknown[] = []) => {
        queries.push(sql);
        if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql)) return { rows: [], rowCount: 0 };
        if (sql.includes('FROM referral_order_attributions') && sql.includes('FOR UPDATE')) {
          return { rows: Number(values[0]) === attribution.id ? [{ ...attribution }] : [], rowCount: 1 };
        }
        if (sql.includes('SELECT amount_cents FROM referral_commissions')) {
          const saved = commissions.find((row) => row.id === Number(values[0]));
          return { rows: saved ? [{ amount_cents: saved.amount_cents }] : [], rowCount: saved ? 1 : 0 };
        }
        if (sql.includes('SELECT commission_percent FROM referral_profiles')) {
          return { rows: [{ commission_percent: commissionRate }], rowCount: 1 };
        }
        if (sql.includes('FROM referral_service_commission_rates')) {
          return { rows: [], rowCount: 0 };
        }
        if (sql.includes('INSERT INTO referral_commissions')) {
          const [
            profileId,
            amountCents,
            description,
            createdBy,
            saleAmountCents,
            rateSnapshot,
            servicePath,
            submissionId,
            customerName,
            orderReference,
          ] = values;
          const commission = {
            id: commissions.length + 1,
            profile_id: Number(profileId),
            amount_cents: Number(amountCents),
            currency: 'ZAR',
            description: String(description),
            status: 'pending',
            created_at: new Date().toISOString(),
            paid_at: null,
            sale_amount_cents: Number(saleAmountCents),
            commission_rate_percent: Number(rateSnapshot),
            service_path: String(servicePath),
            order_submission_id: Number(submissionId),
            customer_name: String(customerName),
            order_reference: String(orderReference),
            created_by: String(createdBy),
          };
          commissions.push(commission);
          return { rows: [{ id: commission.id }], rowCount: 1 };
        }
        if (sql.includes('UPDATE referral_order_attributions') && sql.includes("SET status = 'confirmed'")) {
          attribution.status = 'confirmed';
          attribution.sale_amount_cents = Number(values[0]);
          attribution.commission_id = Number(values[1]);
          return { rows: [], rowCount: 1 };
        }
        throw new Error(`Unexpected client query: ${sql}`);
      },
      release: () => undefined,
    }),
  };
  return { pool: pool as unknown as Pool, attribution, commissions, queries };
};

const withApi = async (pool: Pool, run: (baseUrl: string) => Promise<void>) => {
  const app = express();
  app.use(express.json());
  app.use('/api/admin', (request, _response, next) => {
    (request as AuthRequest).authUser = {
      id: 'admin-user',
      email: 'admin@example.test',
      first_name: 'Admin',
      last_name: 'Test',
      whatsapp_number: '',
      role: 'admin',
      is_active: true,
      email_verified_at: null,
    };
    next();
  });
  app.use('/api/admin', createAdminReferralCommissionRouter(pool));
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  const previousAdminEmail = process.env.ADMIN_EMAIL;
  process.env.ADMIN_EMAIL = 'admin@example.test';
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    if (previousAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = previousAdminEmail;
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
};

test('only admin confirmation creates a commission and preserves customer and order references in the ledger', async () => {
  const { pool, attribution, commissions } = makePool();
  await withApi(pool, async (baseUrl) => {
    const queue = await fetch(`${baseUrl}/api/admin/affiliate-orders`);
    assert.equal(queue.status, 200);
    assert.deepEqual(await queue.json(), {
      orders: [{
        id: '91',
        customerName: 'Alex Customer',
        orderReference: 'IPT-2026-000321',
      }],
    });
    assert.equal(commissions.length, 0, 'visits and submitted leads do not create commissions');

    const confirmed = await fetch(`${baseUrl}/api/admin/affiliate-orders/91/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ saleAmount: '2000.00' }),
    });
    assert.equal(confirmed.status, 201);
    assert.deepEqual(await confirmed.json(), {
      saved: true,
      duplicate: false,
      commissionId: 1,
      amountCents: 13000,
      saleAmountCents: 200000,
      commissionRatePercent: 6.5,
      servicePath: '/services/landline-numbers',
    });
    assert.equal(attribution.status, 'confirmed');
    assert.equal(commissions.length, 1);
    assert.equal(commissions[0].customer_name, 'Alex Customer');
    assert.equal(commissions[0].order_reference, 'IPT-2026-000321');
    assert.equal(commissions[0].order_submission_id, 321);

    const retry = await fetch(`${baseUrl}/api/admin/affiliate-orders/91/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ saleAmount: '2000.00' }),
    });
    assert.equal(retry.status, 200);
    assert.deepEqual(await retry.json(), {
      saved: true,
      duplicate: true,
      commissionId: 1,
      amountCents: 13000,
    });
    assert.equal(commissions.length, 1, 'confirming the same order twice must not duplicate commissions');

    const ledgerResponse = await fetch(`${baseUrl}/api/admin/referrals`);
    assert.equal(ledgerResponse.status, 200);
    const ledger = await ledgerResponse.json() as { commissions: Record<string, unknown>[] };
    assert.equal(ledger.commissions[0].customer_name, 'Alex Customer');
    assert.equal(ledger.commissions[0].order_reference, 'IPT-2026-000321');
  });
});

test('an admin cannot create an order commission without a configured rate or a valid sale amount', async () => {
  const { pool, commissions, queries } = makePool('0');
  await withApi(pool, async (baseUrl) => {
    const invalidAmount = await fetch(`${baseUrl}/api/admin/affiliate-orders/91/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ saleAmount: '0' }),
    });
    assert.equal(invalidAmount.status, 400);

    const noRate = await fetch(`${baseUrl}/api/admin/affiliate-orders/91/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ saleAmount: '2000' }),
    });
    assert.equal(noRate.status, 409);
    assert.equal(commissions.length, 0);
    assert.ok(queries.includes('ROLLBACK'));
  });
});

test('rejected affiliate orders remain out of the commission ledger', async () => {
  const { pool, attribution, commissions } = makePool();
  await withApi(pool, async (baseUrl) => {
    const rejected = await fetch(`${baseUrl}/api/admin/affiliate-orders/91/reject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: 'Order did not proceed.' }),
    });
    assert.equal(rejected.status, 200);
    assert.deepEqual(await rejected.json(), { saved: true });
    assert.equal(attribution.status, 'rejected');
    assert.equal(commissions.length, 0);

    const followUp = await fetch(`${baseUrl}/api/admin/affiliate-orders/91/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ saleAmount: '2000' }),
    });
    assert.equal(followUp.status, 409);
    assert.equal(commissions.length, 0);
  });
});
