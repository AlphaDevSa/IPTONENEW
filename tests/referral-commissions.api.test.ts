import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import type { Pool } from 'pg';
import { test } from 'node:test';
import type { AuthRequest } from '../server/auth';
import { createAdminReferralCommissionRouter } from '../server/referralCommissions';

type SavedCommission = {
  id: number;
  profileId: number;
  amountCents: number;
  description: string;
  createdBy: string;
  saleAmountCents: number | null;
  commissionRatePercent: number | null;
  servicePath: string | null;
  status: 'pending' | 'approved' | 'paid';
  paidAt: string | null;
  idempotencyKey: string | null;
};

type SavedStatusHistory = {
  id: number;
  commission_id: number;
  previous_status: SavedCommission['status'];
  new_status: SavedCommission['status'];
  changed_by: string;
  changed_by_email: string;
  changed_at: string;
  reason: string | null;
};

const makePool = (
  affiliateRate = '5',
  options: { failStatusHistoryInsertOnce?: boolean; failCommissionInsertAfterWriteOnce?: boolean } = {},
) => {
  const serviceRates = new Map<string, string>();
  const commissions: SavedCommission[] = [];
  const statusHistory: SavedStatusHistory[] = [];
  const queries: string[] = [];
  const profileExists = true;
  let failStatusHistoryInsertOnce = options.failStatusHistoryInsertOnce ?? false;
  let failCommissionInsertAfterWriteOnce = options.failCommissionInsertAfterWriteOnce ?? false;
  const rateKey = (profileId: unknown, servicePath: unknown) => `${profileId}:${servicePath}`;

  const pool = {
    query: async (sql: string, values: unknown[] = []) => {
      queries.push(sql);
      if (sql.includes('FROM referral_profiles p') && sql.includes('outstanding_cents')) {
        const outstandingCents = commissions
          .filter((commission) => commission.status !== 'paid')
          .reduce((total, commission) => total + commission.amountCents, 0);
        const paidCents = commissions
          .filter((commission) => commission.status === 'paid')
          .reduce((total, commission) => total + commission.amountCents, 0);
        return {
          rows: [{
            id: 1,
            referral_code: 'AFFILIATE1',
            landing_path: '/',
            display_name: 'Affiliate One',
            email: 'affiliate@example.test',
            company_name: null,
            phone: '0123456789',
            commission_percent: affiliateRate,
            is_active: true,
            clicks: 0,
            leads: 0,
            outstanding_cents: outstandingCents,
            paid_cents: paidCents,
          }],
          rowCount: 1,
        };
      }
      if (sql.includes('FROM referral_commissions c JOIN referral_profiles p')) {
        return {
          rows: commissions.map((commission) => ({
            id: commission.id,
            profile_id: commission.profileId,
            amount_cents: commission.amountCents,
            currency: 'ZAR',
            description: commission.description,
            status: commission.status,
            paid_at: commission.paidAt,
            sale_amount_cents: commission.saleAmountCents,
            commission_rate_percent: commission.commissionRatePercent,
            service_path: commission.servicePath,
            display_name: 'Affiliate One',
            email: 'affiliate@example.test',
            referral_code: 'AFFILIATE1',
          })),
          rowCount: commissions.length,
        };
      }
      if (sql.includes('FROM referral_commission_status_history')) {
        return {
          rows: statusHistory
            .filter((entry) => entry.commission_id === Number(values[0]))
            .sort((a, b) => b.id - a.id),
          rowCount: statusHistory.filter((entry) => entry.commission_id === Number(values[0])).length,
        };
      }
      if (sql.includes('FROM referral_commissions') && sql.includes('idempotency_key =')) {
        const commission = commissions.find((entry) => entry.createdBy === String(values[0])
          && entry.idempotencyKey === String(values[1]));
        return {
          rows: commission ? [{
            id: commission.id,
            profile_id: commission.profileId,
            amount_cents: commission.amountCents,
            description: commission.description,
            sale_amount_cents: commission.saleAmountCents,
            commission_rate_percent: commission.commissionRatePercent,
            service_path: commission.servicePath,
          }] : [],
          rowCount: commission ? 1 : 0,
        };
      }
      if (sql.includes('SELECT id FROM referral_profiles')) {
        return { rows: profileExists ? [{ id: values[0] }] : [], rowCount: profileExists ? 1 : 0 };
      }
      if (sql.includes('INSERT INTO referral_service_commission_rates')) {
        const [profileId, servicePath, rate] = values;
        const row = {
          profile_id: profileId,
          service_path: servicePath,
          commission_percent: String(rate),
          updated_at: new Date().toISOString(),
        };
        serviceRates.set(rateKey(profileId, servicePath), String(rate));
        return { rows: [row], rowCount: 1 };
      }
      if (sql.includes('DELETE FROM referral_service_commission_rates')) {
        serviceRates.delete(rateKey(values[0], values[1]));
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('FROM referral_service_commission_rates')) {
        return {
          rows: [...serviceRates.entries()].map(([key, commission_percent]) => {
            const [profile_id, ...pathParts] = key.split(':');
            return { profile_id: Number(profile_id), service_path: pathParts.join(':'), commission_percent };
          }),
          rowCount: serviceRates.size,
        };
      }
      throw new Error(`Unexpected pool query: ${sql}`);
    },
    connect: async () => {
      let transactionSnapshot: {
        commissions: SavedCommission[];
        statusHistory: SavedStatusHistory[];
      } | null = null;
      return {
      query: async (sql: string, values: unknown[] = []) => {
        queries.push(sql);
        if (sql === 'BEGIN') {
          transactionSnapshot = {
            commissions: commissions.map((commission) => ({ ...commission })),
            statusHistory: statusHistory.map((entry) => ({ ...entry })),
          };
          return { rows: [], rowCount: 0 };
        }
        if (sql === 'COMMIT') {
          transactionSnapshot = null;
          return { rows: [], rowCount: 0 };
        }
        if (sql === 'ROLLBACK') {
          if (transactionSnapshot) {
            commissions.splice(0, commissions.length, ...transactionSnapshot.commissions);
            statusHistory.splice(0, statusHistory.length, ...transactionSnapshot.statusHistory);
            transactionSnapshot = null;
          }
          return { rows: [], rowCount: 0 };
        }
        if (sql.includes('SELECT status FROM referral_commissions')) {
          const commission = commissions.find((entry) => entry.id === Number(values[0]));
          return { rows: commission ? [{ status: commission.status }] : [], rowCount: commission ? 1 : 0 };
        }
        if (sql.includes('UPDATE referral_commissions SET status =')) {
          const [status, id] = values as ['pending' | 'approved' | 'paid', number];
          const commission = commissions.find((entry) => entry.id === Number(id));
          if (!commission) return { rows: [], rowCount: 0 };
          commission.status = status;
          commission.paidAt = status === 'paid' ? commission.paidAt ?? new Date().toISOString() : null;
          return { rows: [{ id: commission.id }], rowCount: 1 };
        }
        if (sql.includes('INSERT INTO referral_commission_status_history')) {
          if (failStatusHistoryInsertOnce) {
            failStatusHistoryInsertOnce = false;
            throw new Error('Simulated status history insert failure');
          }
          const [commissionId, previousStatus, newStatus, changedBy, changedByEmail, reason] = values;
          const entry: SavedStatusHistory = {
            id: statusHistory.length + 1,
            commission_id: Number(commissionId),
            previous_status: previousStatus as SavedCommission['status'],
            new_status: newStatus as SavedCommission['status'],
            changed_by: String(changedBy),
            changed_by_email: String(changedByEmail),
            changed_at: new Date(Date.now() + statusHistory.length).toISOString(),
            reason: typeof reason === 'string' ? reason : null,
          };
          statusHistory.push(entry);
          return { rows: [entry], rowCount: 1 };
        }
        if (sql.includes('SELECT commission_percent FROM referral_profiles')) {
          return { rows: [{ commission_percent: affiliateRate }], rowCount: 1 };
        }
        if (sql.includes('FROM referral_commissions') && sql.includes('idempotency_key =')) {
          const commission = commissions.find((entry) => entry.createdBy === String(values[0])
            && entry.idempotencyKey === String(values[1]));
          return {
            rows: commission ? [{
              id: commission.id,
              profile_id: commission.profileId,
              amount_cents: commission.amountCents,
              description: commission.description,
              sale_amount_cents: commission.saleAmountCents,
              commission_rate_percent: commission.commissionRatePercent,
              service_path: commission.servicePath,
            }] : [],
            rowCount: commission ? 1 : 0,
          };
        }
        if (sql.includes('FROM referral_service_commission_rates')) {
          const rate = serviceRates.get(rateKey(values[0], values[1]));
          return { rows: rate === undefined ? [] : [{ commission_percent: rate }], rowCount: rate === undefined ? 0 : 1 };
        }
        if (sql.includes('INSERT INTO referral_commissions')) {
          const [profileId, amountCents, description, createdBy, saleAmountCents, commissionRatePercent, servicePath, idempotencyKey] = values;
          const commission: SavedCommission = {
            id: commissions.length + 1,
            profileId: Number(profileId),
            amountCents: Number(amountCents),
            description: String(description),
            createdBy: String(createdBy),
            saleAmountCents: saleAmountCents === null ? null : Number(saleAmountCents),
            commissionRatePercent: commissionRatePercent === null ? null : Number(commissionRatePercent),
            servicePath: servicePath === null ? null : String(servicePath),
            status: 'pending',
            paidAt: null,
            idempotencyKey: String(idempotencyKey),
          };
          commissions.push(commission);
          if (failCommissionInsertAfterWriteOnce) {
            failCommissionInsertAfterWriteOnce = false;
            throw new Error('Simulated failure after commission insert');
          }
          return { rows: [{ id: commission.id }], rowCount: 1 };
        }
        throw new Error(`Unexpected client query: ${sql}`);
      },
      release: () => undefined,
      };
    },
  };

  return { pool: pool as unknown as Pool, serviceRates, commissions, statusHistory, queries };
};

const withApi = async (
  pool: Pool,
  run: (baseUrl: string) => Promise<void>,
  sendApprovalEmail?: Parameters<typeof createAdminReferralCommissionRouter>[1],
) => {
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
  app.use('/api/admin', createAdminReferralCommissionRouter(pool, sendApprovalEmail));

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

const putServiceRate = (baseUrl: string, servicePath: string, commissionPercent: number | null) =>
  fetch(`${baseUrl}/api/admin/referrals/1/service-rates`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ servicePath, commissionPercent }),
  });

const postCommission = (baseUrl: string, body: Record<string, unknown>) =>
  fetch(`${baseUrl}/api/admin/commissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const setCommissionStatus = (baseUrl: string, id: number, status: string, expectedStatus?: string, reason?: string) =>
  fetch(`${baseUrl}/api/admin/commissions/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      status,
      ...(expectedStatus === undefined ? {} : { expectedStatus }),
      ...(reason === undefined ? {} : { reason }),
    }),
  });

const getCommissionStatusHistory = (baseUrl: string, id: number) =>
  fetch(`${baseUrl}/api/admin/commissions/${id}/status-history`);

test('legacy commission history loads with its original fields and a null reason', async () => {
  const { pool, statusHistory } = makePool();
  const changedAt = '2026-10-12T08:45:00.000Z';
  statusHistory.push({
    id: 17,
    commission_id: 42,
    previous_status: 'pending',
    new_status: 'approved',
    changed_by: 'legacy-admin',
    changed_by_email: 'legacy-admin@example.test',
    changed_at: changedAt,
    reason: null,
  });

  await withApi(pool, async (baseUrl) => {
    const response = await getCommissionStatusHistory(baseUrl, 42);
    assert.equal(response.status, 200);
    const payload = await response.json() as { history: SavedStatusHistory[] };
    assert.deepEqual(payload.history, [{
      id: 17,
      commission_id: 42,
      previous_status: 'pending',
      new_status: 'approved',
      changed_by: 'legacy-admin',
      changed_by_email: 'legacy-admin@example.test',
      changed_at: changedAt,
      reason: null,
    }]);
  });
});

test('admin can approve a referral profile without changing its commission details', async () => {
  const queries: { sql: string; values: unknown[] }[] = [];
  const approvedEmails: { email: string; referral_code: string }[] = [];
  const pool = {
    query: async (sql: string, values: unknown[] = []) => {
      queries.push({ sql, values });
      if (sql.includes('UPDATE referral_profiles') && values[0] === 17) {
        return {
          rows: [{
            id: 17,
            email: 'partner@example.test',
            display_name: 'Pending Partner',
            referral_code: 'IPT-PENDING17',
            landing_path: '/',
          }],
          rowCount: 1,
        };
      }
      if (sql.includes('UPDATE referral_profiles')) return { rows: [], rowCount: 0 };
      throw new Error(`Unexpected query: ${sql}`);
    },
  } as unknown as Pool;

  await withApi(pool, async (baseUrl) => {
    const approved = await fetch(`${baseUrl}/api/admin/referrals/17/approve`, { method: 'POST' });
    assert.equal(approved.status, 200);
    assert.deepEqual(await approved.json(), { approved: true, id: 17, emailStatus: 'sent' });

    const update = queries[0];
    assert.deepEqual(update.values, [17]);
    assert.match(update.sql, /SET is_active = TRUE, updated_at = NOW\(\)/);
    assert.doesNotMatch(update.sql, /commission_percent|company_name/);

    const missing = await fetch(`${baseUrl}/api/admin/referrals/99/approve`, { method: 'POST' });
    assert.equal(missing.status, 404);
    const invalid = await fetch(`${baseUrl}/api/admin/referrals/not-an-id/approve`, { method: 'POST' });
    assert.equal(invalid.status, 400);
    assert.equal(queries.length, 2);
  }, async (_pool, profile) => {
    approvedEmails.push({ email: profile.email, referral_code: profile.referral_code });
    return 'sent';
  });
  assert.deepEqual(approvedEmails, [{ email: 'partner@example.test', referral_code: 'IPT-PENDING17' }]);
});

const getAdminDashboard = async (baseUrl: string) => {
  const response = await fetch(`${baseUrl}/api/admin/referrals`);
  assert.equal(response.status, 200);
  return response.json() as Promise<{
    referrals: Array<{ outstanding_cents: number; paid_cents: number }>;
    commissions: Array<{ id: number; amount_cents: number; status: string; paid_at: string | null }>;
  }>;
};

const saleDetails = (servicePath: string, saleAmount = '1000') => ({
  profileId: 1,
  calculationMode: 'sale',
  servicePath,
  saleAmount,
  description: 'API commission regression test',
  idempotencyKey: '00000000-0000-4000-8000-000000000001',
});

test('sale commission uses the service-specific rate and preserves its snapshot after a rate change', async () => {
  const { pool, commissions } = makePool('5');
  await withApi(pool, async (baseUrl) => {
    const servicePath = '/services/hosted-pbx';
    const setRate = await putServiceRate(baseUrl, servicePath, 7.5);
    assert.equal(setRate.status, 200);

    const created = await postCommission(baseUrl, saleDetails(servicePath));
    assert.equal(created.status, 201);
    assert.deepEqual(await created.json(), {
      saved: true,
      duplicate: false,
      commissionId: 1,
      amountCents: 7500,
      saleAmountCents: 100000,
      commissionRatePercent: 7.5,
      servicePath,
    });

    const changedRate = await putServiceRate(baseUrl, servicePath, 9.25);
    assert.equal(changedRate.status, 200);
    assert.deepEqual(commissions[0], {
      id: 1,
      profileId: 1,
      amountCents: 7500,
      description: 'API commission regression test',
      createdBy: 'admin-user',
      saleAmountCents: 100000,
      commissionRatePercent: 7.5,
      servicePath,
      status: 'pending',
      paidAt: null,
      idempotencyKey: saleDetails(servicePath).idempotencyKey,
    });
  });
});

test('sale commission falls back to the affiliate-wide rate when no service override exists', async () => {
  const { pool, commissions } = makePool('4.25');
  await withApi(pool, async (baseUrl) => {
    const response = await postCommission(baseUrl, saleDetails('/services/sip-trunks', '2000'));
    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), {
      saved: true,
      duplicate: false,
      commissionId: 1,
      amountCents: 8500,
      saleAmountCents: 200000,
      commissionRatePercent: 4.25,
      servicePath: '/services/sip-trunks',
    });
    assert.equal(commissions[0].commissionRatePercent, 4.25);
  });
});

test('a zero service override blocks fallback to the affiliate-wide rate', async () => {
  const { pool, commissions } = makePool('5');
  await withApi(pool, async (baseUrl) => {
    const servicePath = '/services/hosted-pbx';
    assert.equal((await putServiceRate(baseUrl, servicePath, 0)).status, 200);
    const response = await postCommission(baseUrl, saleDetails(servicePath));
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), {
      error: 'Set a commission rate greater than 0% for this service or its affiliate profile first.',
    });
    assert.equal(commissions.length, 0);
  });
});

test('unsupported service paths are rejected for both rate settings and sale commissions', async () => {
  const { pool, commissions } = makePool();
  await withApi(pool, async (baseUrl) => {
    const invalidRate = await putServiceRate(baseUrl, '/services/not-a-service', 8);
    assert.equal(invalidRate.status, 400);
    assert.deepEqual(await invalidRate.json(), { error: 'Choose a supported service.' });

    const invalidSale = await postCommission(baseUrl, saleDetails('/services/not-a-service'));
    assert.equal(invalidSale.status, 400);
    assert.deepEqual(await invalidSale.json(), { error: 'Choose the service for this sale.' });
    assert.equal(commissions.length, 0);
  });
});

test('manual commission entries do not read or store service-rate settings', async () => {
  const { pool, commissions, queries } = makePool('5');
  await withApi(pool, async (baseUrl) => {
    assert.equal((await putServiceRate(baseUrl, '/services/hosted-pbx', 25)).status, 200);
    queries.length = 0;

    const response = await postCommission(baseUrl, {
      profileId: 1,
      amount: '12.34',
      description: 'Manual adjustment',
      idempotencyKey: '00000000-0000-4000-8000-000000000002',
    });
    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), {
      saved: true,
      duplicate: false,
      commissionId: 1,
      amountCents: 1234,
      saleAmountCents: null,
      commissionRatePercent: null,
      servicePath: null,
    });
    assert.equal(queries.some((sql) => sql.includes('FROM referral_service_commission_rates')), false);
    assert.deepEqual(commissions[0], {
      id: 1,
      profileId: 1,
      amountCents: 1234,
      description: 'Manual adjustment',
      createdBy: 'admin-user',
      saleAmountCents: null,
      commissionRatePercent: null,
      servicePath: null,
      status: 'pending',
      paidAt: null,
      idempotencyKey: '00000000-0000-4000-8000-000000000002',
    });
  });
});

test('commission status changes keep dashboard totals and amount stable on repeated paid updates', async () => {
  const { pool, commissions, statusHistory } = makePool();
  await withApi(pool, async (baseUrl) => {
    const created = await postCommission(baseUrl, {
      profileId: 1,
      amount: '12.34',
      description: 'Status transition regression test',
      idempotencyKey: '00000000-0000-4000-8000-000000000003',
    });
    assert.equal(created.status, 201);

    let dashboard = await getAdminDashboard(baseUrl);
    assert.equal(dashboard.referrals[0].outstanding_cents, 1234);
    assert.equal(dashboard.referrals[0].paid_cents, 0);

    const approved = await setCommissionStatus(baseUrl, 1, 'approved', 'pending', 'Verified against the signed order.');
    assert.equal(approved.status, 200);
    dashboard = await getAdminDashboard(baseUrl);
    assert.equal(dashboard.referrals[0].outstanding_cents, 1234);
    assert.equal(dashboard.referrals[0].paid_cents, 0);

    const paid = await setCommissionStatus(baseUrl, 1, 'paid', 'approved');
    assert.equal(paid.status, 200);
    dashboard = await getAdminDashboard(baseUrl);
    assert.equal(dashboard.referrals[0].outstanding_cents, 0);
    assert.equal(dashboard.referrals[0].paid_cents, 1234);
    const paidAt = dashboard.commissions[0].paid_at;
    assert.ok(paidAt);

    const repeatedPaid = await setCommissionStatus(baseUrl, 1, 'paid', 'paid');
    assert.equal(repeatedPaid.status, 200);
    dashboard = await getAdminDashboard(baseUrl);
    assert.equal(dashboard.referrals[0].outstanding_cents, 0);
    assert.equal(dashboard.referrals[0].paid_cents, 1234);
    assert.equal(dashboard.commissions[0].amount_cents, 1234);
    assert.equal(dashboard.commissions[0].paid_at, paidAt);
    assert.equal(commissions.length, 1);
    assert.equal(statusHistory.length, 3);
    assert.deepEqual(statusHistory.map(({ previous_status, new_status }) => [previous_status, new_status]), [
      ['pending', 'approved'],
      ['approved', 'paid'],
      ['paid', 'paid'],
    ]);
    assert.deepEqual(statusHistory.map(({ reason }) => reason), ['Verified against the signed order.', null, null]);
    assert.ok(statusHistory.every((entry) => entry.changed_by === 'admin-user'
      && entry.changed_by_email === 'admin@example.test'));

    const reversed = await setCommissionStatus(baseUrl, 1, 'approved', 'paid', 'Payment was reversed by the bank.');
    assert.equal(reversed.status, 200);
    dashboard = await getAdminDashboard(baseUrl);
    assert.equal(dashboard.referrals[0].outstanding_cents, 1234);
    assert.equal(dashboard.referrals[0].paid_cents, 0);
    assert.equal(dashboard.commissions[0].status, 'approved');
    assert.equal(dashboard.commissions[0].amount_cents, 1234);
    assert.equal(dashboard.commissions[0].paid_at, null);
    assert.equal(statusHistory.length, 4);
    assert.deepEqual(
      statusHistory.map(({ previous_status, new_status }) => [previous_status, new_status]),
      [
        ['pending', 'approved'],
        ['approved', 'paid'],
        ['paid', 'paid'],
        ['paid', 'approved'],
      ],
    );
    assert.equal(statusHistory[3].reason, 'Payment was reversed by the bank.');

    const historyResponse = await getCommissionStatusHistory(baseUrl, 1);
    assert.equal(historyResponse.status, 200);
    const historyPayload = await historyResponse.json() as { history: SavedStatusHistory[] };
    assert.deepEqual(historyPayload.history.map((entry) => entry.id), [4, 3, 2, 1]);
    assert.deepEqual(
      [historyPayload.history[0].previous_status, historyPayload.history[0].new_status],
      ['paid', 'approved'],
    );
    assert.equal(historyPayload.history[0].reason, 'Payment was reversed by the bank.');
    assert.equal(historyPayload.history[0].changed_by_email, 'admin@example.test');
    assert.equal(historyPayload.history[3].reason, 'Verified against the signed order.');
  });
});

test('stale commission status updates return the latest status without changing totals or history', async () => {
  const { pool, commissions, statusHistory } = makePool();
  await withApi(pool, async (baseUrl) => {
    const created = await postCommission(baseUrl, {
      profileId: 1,
      amount: '12.34',
      description: 'Stale status regression test',
      idempotencyKey: '00000000-0000-4000-8000-000000000007',
    });
    assert.equal(created.status, 201);

    // Both administrators loaded "pending". The first update changes it to "approved".
    const firstAdminUpdate = await setCommissionStatus(baseUrl, 1, 'approved', 'pending');
    assert.equal(firstAdminUpdate.status, 200);
    const historyBeforeStaleUpdate = structuredClone(statusHistory);

    // The second administrator's stale screen must not replace the newer status.
    const staleUpdate = await setCommissionStatus(baseUrl, 1, 'paid', 'pending');
    assert.equal(staleUpdate.status, 409);
    assert.deepEqual(await staleUpdate.json(), {
      error: 'This commission changed since it was loaded. Refresh the dashboard before trying again.',
      currentStatus: 'approved',
    });
    assert.equal(commissions[0].status, 'approved');
    assert.equal(commissions[0].paidAt, null);
    assert.deepEqual(statusHistory, historyBeforeStaleUpdate);

    const dashboard = await getAdminDashboard(baseUrl);
    assert.equal(dashboard.referrals[0].outstanding_cents, 1234);
    assert.equal(dashboard.referrals[0].paid_cents, 0);
    assert.equal(dashboard.commissions[0].status, 'approved');
  });
});

test('commission status updates reject reasons longer than 300 characters', async () => {
  const { pool, commissions, statusHistory } = makePool();
  await withApi(pool, async (baseUrl) => {
    const created = await postCommission(baseUrl, {
      profileId: 1,
      amount: '12.34',
      description: 'Status reason validation test',
      idempotencyKey: '00000000-0000-4000-8000-000000000006',
    });
    assert.equal(created.status, 201);

    const missingExpectedStatus = await setCommissionStatus(baseUrl, 1, 'approved');
    assert.equal(missingExpectedStatus.status, 400);

    const invalidUpdate = await setCommissionStatus(baseUrl, 1, 'approved', 'pending', 'x'.repeat(301));
    assert.equal(invalidUpdate.status, 400);
    assert.equal(commissions[0].status, 'pending');
    assert.equal(statusHistory.length, 0);
  });
});

test('commission status changes can be retried after audit history recovers', async () => {
  const { pool, commissions, statusHistory } = makePool('5', { failStatusHistoryInsertOnce: true });
  await withApi(pool, async (baseUrl) => {
    const created = await postCommission(baseUrl, {
      profileId: 1,
      amount: '12.34',
      description: 'Audit failure rollback regression test',
      idempotencyKey: '00000000-0000-4000-8000-000000000005',
    });
    assert.equal(created.status, 201);

    const failedUpdate = await setCommissionStatus(baseUrl, 1, 'paid', 'pending');
    assert.equal(failedUpdate.status, 500);
    assert.deepEqual(await failedUpdate.json(), { error: 'Unable to update commission.' });
    assert.deepEqual(commissions.map(({ status, amountCents, paidAt }) => ({ status, amountCents, paidAt })), [
      { status: 'pending', amountCents: 1234, paidAt: null },
    ]);
    assert.equal(statusHistory.length, 0);

    const dashboard = await getAdminDashboard(baseUrl);
    assert.equal(dashboard.referrals[0].outstanding_cents, 1234);
    assert.equal(dashboard.referrals[0].paid_cents, 0);
    assert.equal(dashboard.commissions[0].status, 'pending');
    assert.equal(dashboard.commissions[0].amount_cents, 1234);
    assert.equal(dashboard.commissions[0].paid_at, null);

    const retry = await setCommissionStatus(baseUrl, 1, 'paid', 'pending');
    assert.equal(retry.status, 200);
    assert.deepEqual(await retry.json(), { saved: true });
    assert.equal(commissions.length, 1);
    assert.equal(commissions[0].status, 'paid');
    assert.equal(commissions[0].amountCents, 1234);
    assert.ok(commissions[0].paidAt, 'the successful retry should set paid_at');
    assert.equal(statusHistory.length, 1, 'only the successful retry should add a history entry');
    assert.deepEqual(
      {
        commission_id: statusHistory[0].commission_id,
        previous_status: statusHistory[0].previous_status,
        new_status: statusHistory[0].new_status,
        changed_by: statusHistory[0].changed_by,
        changed_by_email: statusHistory[0].changed_by_email,
        reason: statusHistory[0].reason,
      },
      {
        commission_id: 1,
        previous_status: 'pending',
        new_status: 'paid',
        changed_by: 'admin-user',
        changed_by_email: 'admin@example.test',
        reason: null,
      },
    );

    const recoveredDashboard = await getAdminDashboard(baseUrl);
    assert.equal(recoveredDashboard.referrals[0].outstanding_cents, 0);
    assert.equal(recoveredDashboard.referrals[0].paid_cents, 1234);
    assert.equal(recoveredDashboard.commissions[0].status, 'paid');
    assert.equal(recoveredDashboard.commissions[0].amount_cents, 1234);
    assert.equal(recoveredDashboard.commissions[0].paid_at, commissions[0].paidAt);

    const historyResponse = await getCommissionStatusHistory(baseUrl, 1);
    assert.equal(historyResponse.status, 200);
    const historyPayload = await historyResponse.json() as { history: SavedStatusHistory[] };
    assert.equal(historyPayload.history.length, 1);
    assert.equal(historyPayload.history[0].previous_status, 'pending');
    assert.equal(historyPayload.history[0].new_status, 'paid');
  });
});

test('a failed commission save rolls back and the same request can be retried', async () => {
  const { pool, commissions, queries } = makePool('5', { failCommissionInsertAfterWriteOnce: true });
  await withApi(pool, async (baseUrl) => {
    const request = saleDetails('/services/hosted-pbx', '2000');
    const failed = await postCommission(baseUrl, request);
    assert.equal(failed.status, 500);
    assert.deepEqual(await failed.json(), { error: 'Unable to add commission.' });
    assert.equal(commissions.length, 0, 'the rolled-back attempt must leave no partial ledger row');
    assert.ok(queries.includes('ROLLBACK'));

    const retry = await postCommission(baseUrl, request);
    assert.equal(retry.status, 201);
    assert.deepEqual(await retry.json(), {
      saved: true,
      duplicate: false,
      commissionId: 1,
      amountCents: 10000,
      saleAmountCents: 200000,
      commissionRatePercent: 5,
      servicePath: '/services/hosted-pbx',
    });
    assert.deepEqual(commissions, [{
      id: 1,
      profileId: 1,
      amountCents: 10000,
      description: 'API commission regression test',
      createdBy: 'admin-user',
      saleAmountCents: 200000,
      commissionRatePercent: 5,
      servicePath: '/services/hosted-pbx',
      status: 'pending',
      paidAt: null,
      idempotencyKey: request.idempotencyKey,
    }]);
    assert.equal(commissions.length, 1);
  });
});

test('retries of the same commission return the saved result without adding a ledger entry', async () => {
  const { pool, commissions } = makePool('5');
  await withApi(pool, async (baseUrl) => {
    const request = saleDetails('/services/hosted-pbx');
    const initial = await postCommission(baseUrl, request);
    assert.equal(initial.status, 201);
    const retry = await postCommission(baseUrl, request);
    assert.equal(retry.status, 200);
    assert.deepEqual(await retry.json(), {
      saved: true,
      duplicate: true,
      commissionId: 1,
      amountCents: 5000,
      saleAmountCents: 100000,
      commissionRatePercent: 5,
      servicePath: '/services/hosted-pbx',
    });
    assert.equal(commissions.length, 1);
  });
});

test('a new request ID allows a separate commission with otherwise identical details', async () => {
  const { pool, commissions } = makePool('5');
  await withApi(pool, async (baseUrl) => {
    const first = await postCommission(baseUrl, saleDetails('/services/hosted-pbx'));
    const second = await postCommission(baseUrl, {
      ...saleDetails('/services/hosted-pbx'),
      idempotencyKey: '00000000-0000-4000-8000-000000000004',
    });
    assert.equal(first.status, 201);
    assert.equal(second.status, 201);
    assert.equal(commissions.length, 2);
  });
});

test('an idempotency key cannot be reused for a different commission', async () => {
  const { pool, commissions } = makePool('5');
  await withApi(pool, async (baseUrl) => {
    assert.equal((await postCommission(baseUrl, saleDetails('/services/hosted-pbx'))).status, 201);
    const conflict = await postCommission(baseUrl, saleDetails('/services/hosted-pbx', '2000'));
    assert.equal(conflict.status, 409);
    assert.equal(commissions.length, 1);
  });
});
