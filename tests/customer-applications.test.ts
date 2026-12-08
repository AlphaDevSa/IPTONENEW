import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import type { Request } from 'express';
import type { Pool } from 'pg';
import test from 'node:test';
import {
  createAdminCustomerApplicationsRouter,
  createCustomerApplicationInvite,
  createCustomerApplicationRouter,
} from '../server/customerApplications';

test('order application links are one-use and encrypt details and downloadable documents', async () => {
  const originalSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'test-only-session-secret-for-customer-applications';
  let used = false;
  const queries: { sql: string; values?: unknown[] }[] = [];
  const storedDocuments: { key: string; contentType: string; extension: string; size: number; encryptedContent: Buffer }[] = [];
  const transaction = {
    query: async (sql: string, values?: unknown[]) => {
      queries.push({ sql, values });
      if (sql.includes('SELECT id::text AS id FROM customer_applications')) {
        return { rows: used ? [] : [{ id: '1' }], rowCount: used ? 0 : 1 };
      }
      if (sql.includes('INSERT INTO customer_application_documents')) {
        storedDocuments.push({
          key: String(values?.[1]),
          contentType: String(values?.[2]),
          extension: String(values?.[3]),
          size: Number(values?.[4]),
          encryptedContent: values?.[5] as Buffer,
        });
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('UPDATE customer_applications')) {
        if (used) return { rows: [], rowCount: 0 };
        used = true;
        return { rows: [{ submitted_at: '2026-12-08T10:00:00.000Z' }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    release: () => undefined,
  };
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      queries.push({ sql, values });
      if (sql.includes('FROM customer_application_documents')) {
        const document = storedDocuments.find((item) => item.key === values?.[1]);
        return {
          rows: document ? [{
            content_type: document.contentType,
            extension: document.extension,
            byte_size: document.size,
            encrypted_content: document.encryptedContent,
          }] : [],
          rowCount: document ? 1 : 0,
        };
      }
      if (sql.includes('SELECT id FROM customer_applications')) {
        return { rows: used ? [] : [{ id: '1' }], rowCount: used ? 0 : 1 };
      }
      if (sql.includes('UPDATE customer_applications')) {
        if (used) return { rows: [], rowCount: 0 };
        used = true;
        return { rows: [{ submitted_at: '2026-12-08T10:00:00.000Z' }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    connect: async () => transaction,
  } as unknown as Pool;

  const invite = await createCustomerApplicationInvite(pool, 123, 'landline-numbers');
  const token = new URL(invite.path, 'https://iptone.co.za').hash.slice(1);
  const accessToken = new URLSearchParams(token).get('token');
  assert.ok(accessToken);
  assert.match(invite.reference, /^IPT-\d{4}-000123$/);
  assert.match(invite.path, /^\/customer-application#token=[A-Za-z0-9_-]{43}$/);

  const applicationRouter = express();
  applicationRouter.use(express.json());
  applicationRouter.use('/api/customer-applications', createCustomerApplicationRouter(pool));
  const server = applicationRouter.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;

  try {
    const verification = await fetch(`${origin}/api/customer-applications/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: accessToken, reference: invite.reference.toLowerCase() }),
    });
    assert.deepEqual(await verification.json(), { valid: true });

    const form = new FormData();
    for (const [key, value] of Object.entries({
      token: accessToken,
      reference: invite.reference,
      applicantType: 'individual',
      fullName: 'Morgan Example',
      email: 'morgan@example.test',
      phone: '0836000152',
      addressLine1: '10 Example Road',
      addressLine2: '',
      suburb: 'Hatfield',
      city: 'Pretoria',
      province: 'Gauteng',
      postalCode: '0083',
      country: 'South Africa',
      idDocumentType: 'id',
      idNumber: '9001015009087',
      companyName: '',
      companyRegistrationNumber: '',
    })) form.append(key, value);
    const pdf = new Blob([Buffer.from('%PDF-1.4\nPrivate test file')], { type: 'application/pdf' });
    form.append('proofOfAddress', pdf, 'proof-of-address.pdf');
    form.append('idDocument', pdf, 'identity.pdf');

    const submission = await fetch(`${origin}/api/customer-applications/submit`, {
      method: 'POST',
      body: form,
    });
    assert.equal(submission.status, 201);
    assert.deepEqual(await submission.json(), {
      submitted: true,
      reference: invite.reference,
      submittedAt: '2026-12-08T10:00:00.000Z',
    });
    assert.equal(storedDocuments.length, 2);
    assert.ok(storedDocuments.every((file) => Buffer.isBuffer(file.encryptedContent) && file.encryptedContent.length > 29));
    assert.ok(storedDocuments.every((file) => !file.encryptedContent.includes(Buffer.from('%PDF-1.4'))));

    const storedApplication = queries.find((query) => query.sql.includes('UPDATE customer_applications'));
    assert.ok(storedApplication);
    assert.doesNotMatch(String(storedApplication.values?.[0]), /Morgan Example|9001015009087|morgan@example\.test/);

    const secondVerification = await fetch(`${origin}/api/customer-applications/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: accessToken, reference: invite.reference }),
    });
    assert.deepEqual(await secondVerification.json(), { valid: false });

    const adminApp = express();
    adminApp.use((request, _response, next) => {
      (request as Request & { authUser?: { role: 'admin' } }).authUser = { role: 'admin' };
      next();
    });
    adminApp.use('/api/admin/customer-applications', createAdminCustomerApplicationsRouter(pool));
    const adminServer = adminApp.listen(0, '127.0.0.1');
    await once(adminServer, 'listening');
    const adminAddress = adminServer.address();
    assert.ok(adminAddress && typeof adminAddress === 'object');
    try {
      const download = await fetch(
        `http://127.0.0.1:${adminAddress.port}/api/admin/customer-applications/1/documents/proofOfAddress`,
      );
      assert.equal(download.status, 200);
      assert.equal(download.headers.get('content-disposition'), 'attachment; filename="proof-of-address.pdf"');
      assert.deepEqual(
        Buffer.from(await download.arrayBuffer()),
        Buffer.from('%PDF-1.4\nPrivate test file'),
      );
    } finally {
      adminServer.close();
      await once(adminServer, 'close');
    }

    const unauthenticatedApp = express();
    unauthenticatedApp.use('/api/admin/customer-applications', createAdminCustomerApplicationsRouter(pool));
    const unauthenticatedServer = unauthenticatedApp.listen(0, '127.0.0.1');
    await once(unauthenticatedServer, 'listening');
    const unauthenticatedAddress = unauthenticatedServer.address();
    assert.ok(unauthenticatedAddress && typeof unauthenticatedAddress === 'object');
    try {
      const denied = await fetch(
        `http://127.0.0.1:${unauthenticatedAddress.port}/api/admin/customer-applications/1/documents/proofOfAddress`,
      );
      assert.equal(denied.status, 401);
    } finally {
      unauthenticatedServer.close();
      await once(unauthenticatedServer, 'close');
    }
  } finally {
    server.close();
    await once(server, 'close');
    if (originalSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSecret;
  }
});
