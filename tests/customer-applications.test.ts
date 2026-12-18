import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import express from 'express';
import type { Request } from 'express';
import { Pool } from 'pg';
import test from 'node:test';
import {
  sendCustomerApplicationInviteEmail,
  sendCustomerApplicationReceiptEmail,
  sendCustomerApplicationSubmissionEmail,
} from '../server/email';
import {
  addApplicationBusinessDays,
  CUSTOMER_APPLICATION_INVITE_BUSINESS_DAYS,
  createAdminCustomerApplicationsRouter,
  createCustomerApplicationInvite,
  createCustomerApplicationRouter,
  type CustomerApplicationSubmissionEmail,
} from '../server/customerApplications';

test('application links expire after three South African weekdays', () => {
  assert.equal(CUSTOMER_APPLICATION_INVITE_BUSINESS_DAYS, 3);
  assert.equal(
    addApplicationBusinessDays(new Date('2026-12-11T08:30:45.123Z'), 3).toISOString(),
    '2026-12-16T08:30:45.123Z',
  );
  assert.equal(
    addApplicationBusinessDays(new Date('2026-12-11T23:30:45.123Z'), 3).toISOString(),
    '2026-12-15T23:30:45.123Z',
  );
});

test('admin deletion removes the application, encrypted documents, and link delivery history', {
  skip: !process.env.DATABASE_URL,
}, async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const suffix = crypto.randomUUID();
  const applicationData = crypto.randomBytes(48).toString('base64');
  const otherApplicationData = crypto.randomBytes(48).toString('base64');
  const orderFields = { customerName: 'Application deletion regression', plan: 'Test plan' };
  let applicationId: string | undefined;
  let otherApplicationId: string | undefined;
  let orderSubmissionId: string | undefined;
  let otherOrderSubmissionId: string | undefined;
  const servers: ReturnType<typeof express.application.listen>[] = [];
  const encryptedDocuments = new Map<string, Buffer>();
  const otherEncryptedDocuments = new Map<string, Buffer>();
  const closeServer = async (server: ReturnType<typeof express.application.listen>) => {
    server.close();
    await once(server, 'close');
  };

  try {
    const order = await pool.query<{ id: string }>(
      `INSERT INTO form_submissions
         (capture_token, form_name, source_path, submitted_email, fields, channel, delivery_status)
       VALUES ($1, 'Customer application deletion test', '/test/customer-application', $2, $3, 'order_email', 'sent')
       RETURNING id::text AS id`,
      [suffix, `customer-${suffix}@example.test`, JSON.stringify(orderFields)],
    );
    orderSubmissionId = order.rows[0].id;

    const inserted = await pool.query<{ id: string }>(
      `INSERT INTO customer_applications
         (order_submission_id, order_reference, form_key, token_hash, expires_at, application_data_encrypted)
       VALUES ($1, $2, 'test-customer-application', $3, NOW() + INTERVAL '1 day', $4)
       RETURNING id::text AS id`,
      [
        orderSubmissionId,
        `TEST-${suffix}`,
        crypto.createHash('sha256').update(suffix).digest('hex'),
        applicationData,
      ],
    );
    applicationId = inserted.rows[0].id;

    const deliveryAttempts = await pool.query(
      `INSERT INTO customer_application_link_deliveries (application_id, source, delivery_status)
       VALUES ($1, 'customer', 'sent'), ($1, 'admin', 'failed')
       RETURNING id`,
      [applicationId],
    );
    assert.equal(deliveryAttempts.rowCount, 2);

    const documentKeys = ['proofOfAddress', 'idDocument', 'companyRegistration'] as const;
    for (const documentKey of documentKeys) {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', crypto.randomBytes(32), iv);
      const ciphertext = Buffer.concat([cipher.update(`encrypted-${documentKey}`), cipher.final()]);
      const encryptedContent = Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
      encryptedDocuments.set(documentKey, encryptedContent);
      await pool.query(
        `INSERT INTO customer_application_documents
           (application_id, document_key, content_type, extension, byte_size, encrypted_content)
         VALUES ($1, $2, 'application/pdf', 'pdf', 32, $3)`,
        [applicationId, documentKey, encryptedContent],
      );
    }

    const otherOrder = await pool.query<{ id: string }>(
      `INSERT INTO form_submissions
         (capture_token, form_name, source_path, submitted_email, fields, channel, delivery_status)
       VALUES ($1, 'Other customer application deletion test', '/test/customer-application', $2, $3, 'order_email', 'sent')
       RETURNING id::text AS id`,
      [crypto.randomUUID(), `other-customer-${suffix}@example.test`, JSON.stringify({
        customerName: 'Other customer',
        plan: 'Other test plan',
      })],
    );
    otherOrderSubmissionId = otherOrder.rows[0].id;

    const otherInserted = await pool.query<{ id: string }>(
      `INSERT INTO customer_applications
         (order_submission_id, order_reference, form_key, token_hash, expires_at, application_data_encrypted)
       VALUES ($1, $2, 'test-customer-application', $3, NOW() + INTERVAL '1 day', $4)
       RETURNING id::text AS id`,
      [
        otherOrderSubmissionId,
        `OTHER-TEST-${suffix}`,
        crypto.createHash('sha256').update(`other-${suffix}`).digest('hex'),
        otherApplicationData,
      ],
    );
    otherApplicationId = otherInserted.rows[0].id;

    const otherDeliveryAttempts = await pool.query<{
      id: string;
      source: string;
      delivery_status: string;
    }>(
      `INSERT INTO customer_application_link_deliveries (application_id, source, delivery_status)
       VALUES ($1, 'admin', 'sent'), ($1, 'customer', 'failed')
       RETURNING id::text AS id, source, delivery_status`,
      [otherApplicationId],
    );
    assert.equal(otherDeliveryAttempts.rowCount, 2);

    for (const documentKey of documentKeys) {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', crypto.randomBytes(32), iv);
      const ciphertext = Buffer.concat([cipher.update(`other-encrypted-${documentKey}`), cipher.final()]);
      const encryptedContent = Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
      otherEncryptedDocuments.set(documentKey, encryptedContent);
      await pool.query(
        `INSERT INTO customer_application_documents
           (application_id, document_key, content_type, extension, byte_size, encrypted_content)
         VALUES ($1, $2, 'application/pdf', 'pdf', 32, $3)`,
        [otherApplicationId, documentKey, encryptedContent],
      );
    }

    const unauthenticatedApp = express();
    unauthenticatedApp.use('/api/admin/customer-applications', createAdminCustomerApplicationsRouter(pool));
    const unauthenticatedServer = unauthenticatedApp.listen(0, '127.0.0.1');
    servers.push(unauthenticatedServer);
    await once(unauthenticatedServer, 'listening');
    const unauthenticatedAddress = unauthenticatedServer.address();
    assert.ok(unauthenticatedAddress && typeof unauthenticatedAddress === 'object');

    const denied = await fetch(
      `http://127.0.0.1:${unauthenticatedAddress.port}/api/admin/customer-applications/${applicationId}`,
      { method: 'DELETE' },
    );
    assert.equal(denied.status, 401);

    const affiliateApp = express();
    affiliateApp.use((request, _response, next) => {
      (request as Request & { authUser?: { role: 'affiliate' } }).authUser = { role: 'affiliate' };
      next();
    });
    affiliateApp.use('/api/admin/customer-applications', createAdminCustomerApplicationsRouter(pool));
    const affiliateServer = affiliateApp.listen(0, '127.0.0.1');
    servers.push(affiliateServer);
    await once(affiliateServer, 'listening');
    const affiliateAddress = affiliateServer.address();
    assert.ok(affiliateAddress && typeof affiliateAddress === 'object');
    const forbidden = await fetch(
      `http://127.0.0.1:${affiliateAddress.port}/api/admin/customer-applications/${applicationId}`,
      { method: 'DELETE' },
    );
    assert.equal(forbidden.status, 403);

    const retainedApplication = await pool.query(
      'SELECT id, application_data_encrypted FROM customer_applications WHERE id = $1',
      [applicationId],
    );
    const retainedDocuments = await pool.query(
      `SELECT document_key, encrypted_content FROM customer_application_documents
       WHERE application_id = $1 ORDER BY document_key`,
      [applicationId],
    );
    assert.equal(retainedApplication.rowCount, 1);
    assert.equal(retainedApplication.rows[0].application_data_encrypted, applicationData);
    assert.equal(retainedDocuments.rowCount, documentKeys.length);
    assert.deepEqual(
      Object.fromEntries(retainedDocuments.rows.map((document) => [
        document.document_key,
        (document.encrypted_content as Buffer).toString('hex'),
      ])),
      Object.fromEntries([...encryptedDocuments].map(([key, value]) => [key, value.toString('hex')])),
    );

    const adminApp = express();
    adminApp.use((request, _response, next) => {
      (request as Request & { authUser?: { role: 'admin' } }).authUser = { role: 'admin' };
      next();
    });
    adminApp.use('/api/admin/customer-applications', createAdminCustomerApplicationsRouter(pool));
    const adminServer = adminApp.listen(0, '127.0.0.1');
    servers.push(adminServer);
    await once(adminServer, 'listening');
    const adminAddress = adminServer.address();
    assert.ok(adminAddress && typeof adminAddress === 'object');

    const deleted = await fetch(
      `http://127.0.0.1:${adminAddress.port}/api/admin/customer-applications/${applicationId}`,
      { method: 'DELETE' },
    );
    assert.equal(deleted.status, 200);
    assert.deepEqual(await deleted.json(), { deleted: true });

    const deletedDocument = await fetch(
      `http://127.0.0.1:${adminAddress.port}/api/admin/customer-applications/${applicationId}/documents/idDocument`,
    );
    assert.equal(deletedDocument.status, 404);
    assert.deepEqual(await deletedDocument.json(), { error: 'Application document not found.' });

    const listedApplications = await fetch(
      `http://127.0.0.1:${adminAddress.port}/api/admin/customer-applications`,
    );
    assert.equal(listedApplications.status, 200);
    const applicationList = await listedApplications.json() as {
      applications: { id: string }[];
    };
    assert.ok(applicationList.applications.some((application) => application.id === otherApplicationId));
    assert.ok(!applicationList.applications.some((application) => application.id === applicationId));

    const removedApplication = await pool.query(
      'SELECT id FROM customer_applications WHERE id = $1',
      [applicationId],
    );
    const removedDocuments = await pool.query(
      'SELECT document_key FROM customer_application_documents WHERE application_id = $1',
      [applicationId],
    );
    const removedDeliveryAttempts = await pool.query(
      'SELECT id FROM customer_application_link_deliveries WHERE application_id = $1',
      [applicationId],
    );
    const retainedOtherDeliveryAttempts = await pool.query<{
      id: string;
      source: string;
      delivery_status: string;
    }>(
      `SELECT id::text AS id, source, delivery_status
       FROM customer_application_link_deliveries
       WHERE application_id = $1
       ORDER BY id`,
      [otherApplicationId],
    );
    const retainedOrder = await pool.query<{
      id: string;
      submitted_email: string;
      fields: Record<string, unknown>;
    }>(
      'SELECT id::text AS id, submitted_email, fields FROM form_submissions WHERE id = $1',
      [orderSubmissionId],
    );
    const unlinkedApplication = await pool.query(
      'SELECT id FROM customer_applications WHERE order_submission_id = $1',
      [orderSubmissionId],
    );
    assert.equal(removedApplication.rowCount, 0);
    assert.equal(removedDocuments.rowCount, 0);
    assert.equal(removedDeliveryAttempts.rowCount, 0);
    const byId = (left: { id: string }, right: { id: string }) =>
      BigInt(left.id) < BigInt(right.id) ? -1 : BigInt(left.id) > BigInt(right.id) ? 1 : 0;
    assert.deepEqual(
      [...retainedOtherDeliveryAttempts.rows].sort(byId),
      [...otherDeliveryAttempts.rows].sort(byId),
    );

    const retainedOtherApplication = await pool.query(
      'SELECT id, application_data_encrypted FROM customer_applications WHERE id = $1',
      [otherApplicationId],
    );
    const retainedOtherDocuments = await pool.query(
      `SELECT document_key, encrypted_content FROM customer_application_documents
       WHERE application_id = $1 ORDER BY document_key`,
      [otherApplicationId],
    );
    assert.equal(retainedOtherApplication.rowCount, 1);
    assert.equal(retainedOtherApplication.rows[0].application_data_encrypted, otherApplicationData);
    assert.equal(retainedOtherDocuments.rowCount, documentKeys.length);
    assert.deepEqual(
      Object.fromEntries(retainedOtherDocuments.rows.map((document) => [
        document.document_key,
        (document.encrypted_content as Buffer).toString('hex'),
      ])),
      Object.fromEntries([...otherEncryptedDocuments].map(([key, value]) => [key, value.toString('hex')])),
    );

    assert.equal(retainedOrder.rowCount, 1);
    assert.equal(retainedOrder.rows[0].id, orderSubmissionId);
    assert.equal(retainedOrder.rows[0].submitted_email, `customer-${suffix}@example.test`);
    assert.deepEqual(retainedOrder.rows[0].fields, orderFields);
    assert.equal(unlinkedApplication.rowCount, 0);
  } finally {
    await Promise.all(servers.map(closeServer));
    if (applicationId) {
      await pool.query('DELETE FROM customer_applications WHERE id = $1', [applicationId]).catch(() => undefined);
    }
    if (otherApplicationId) {
      await pool.query('DELETE FROM customer_applications WHERE id = $1', [otherApplicationId]).catch(() => undefined);
    }
    if (orderSubmissionId) {
      await pool.query('DELETE FROM form_submissions WHERE id = $1', [orderSubmissionId]).catch(() => undefined);
    }
    if (otherOrderSubmissionId) {
      await pool.query('DELETE FROM form_submissions WHERE id = $1', [otherOrderSubmissionId]).catch(() => undefined);
    }
    await pool.end();
  }
});

test('admin deletion after submission preserves the original order and removes private application data', {
  skip: !process.env.DATABASE_URL,
}, async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const suffix = crypto.randomUUID();
  const orderFields = { customerName: 'Submitted application deletion regression', plan: 'Test plan' };
  const orderEmail = `submitted-customer-${suffix}@example.test`;
  const applicationDetails = JSON.stringify({
    fullName: 'Submitted Applicant',
    email: orderEmail,
    idNumber: '9001015009087',
  });
  const encryptionKey = crypto.createHash('sha256')
    .update('iptone-customer-application-v1:test-only-session-secret-for-customer-applications')
    .digest();
  const encrypt = (plaintext: Buffer | string) => {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey, iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
  };
  const encryptedApplicationData = encrypt(applicationDetails).toString('base64');
  const documentKeys = ['proofOfAddress', 'idDocument', 'companyRegistration'] as const;
  const encryptedDocuments = new Map(
    documentKeys.map((documentKey) => [
      documentKey,
      encrypt(Buffer.from(`%PDF-1.4\nPrivate submitted application file ${documentKey}`)),
    ]),
  );
  let applicationId: string | undefined;
  let orderSubmissionId: string | undefined;
  let server: ReturnType<typeof express.application.listen> | undefined;

  try {
    const order = await pool.query<{ id: string }>(
      `INSERT INTO form_submissions
         (capture_token, form_name, source_path, submitted_email, fields, channel, delivery_status)
       VALUES ($1, 'Submitted customer application deletion test', '/test/customer-application', $2, $3, 'order_email', 'sent')
       RETURNING id::text AS id`,
      [suffix, orderEmail, JSON.stringify(orderFields)],
    );
    orderSubmissionId = order.rows[0].id;

    const inserted = await pool.query<{ id: string }>(
      `INSERT INTO customer_applications
         (order_submission_id, order_reference, form_key, token_hash, expires_at, application_data_encrypted, submitted_at)
       VALUES ($1, $2, 'test-customer-application', $3, NOW() + INTERVAL '1 day', $4, NOW())
       RETURNING id::text AS id`,
      [
        orderSubmissionId,
        `SUBMITTED-TEST-${suffix}`,
        crypto.createHash('sha256').update(`submitted-${suffix}`).digest('hex'),
        encryptedApplicationData,
      ],
    );
    applicationId = inserted.rows[0].id;

    for (const [documentKey, encryptedDocument] of encryptedDocuments) {
      await pool.query(
        `INSERT INTO customer_application_documents
           (application_id, document_key, content_type, extension, byte_size, encrypted_content)
         VALUES ($1, $2, 'application/pdf', 'pdf', 64, $3)`,
        [applicationId, documentKey, encryptedDocument],
      );
    }

    const adminApp = express();
    adminApp.use((request, _response, next) => {
      (request as Request & { authUser?: { role: 'admin' } }).authUser = { role: 'admin' };
      next();
    });
    adminApp.use('/api/admin/customer-applications', createAdminCustomerApplicationsRouter(pool));
    server = adminApp.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address === 'object');

    const deleted = await fetch(
      `http://127.0.0.1:${address.port}/api/admin/customer-applications/${applicationId}`,
      { method: 'DELETE' },
    );
    assert.equal(deleted.status, 200);
    assert.deepEqual(await deleted.json(), { deleted: true });

    const removedApplication = await pool.query(
      'SELECT id, application_data_encrypted FROM customer_applications WHERE id = $1',
      [applicationId],
    );
    const removedDocuments = await pool.query(
      'SELECT document_key, encrypted_content FROM customer_application_documents WHERE application_id = $1',
      [applicationId],
    );
    const retainedOrder = await pool.query<{
      id: string;
      submitted_email: string;
      fields: Record<string, unknown>;
    }>(
      'SELECT id::text AS id, submitted_email, fields FROM form_submissions WHERE id = $1',
      [orderSubmissionId],
    );
    const remainingApplicationsForOrder = await pool.query(
      'SELECT id FROM customer_applications WHERE order_submission_id = $1',
      [orderSubmissionId],
    );

    assert.equal(removedApplication.rowCount, 0);
    assert.equal(removedDocuments.rowCount, 0);
    assert.equal(retainedOrder.rowCount, 1);
    assert.equal(retainedOrder.rows[0].id, orderSubmissionId);
    assert.equal(retainedOrder.rows[0].submitted_email, orderEmail);
    assert.deepEqual(retainedOrder.rows[0].fields, orderFields);
    assert.equal(remainingApplicationsForOrder.rowCount, 0);
  } finally {
    if (server) {
      server.close();
      await once(server, 'close');
    }
    if (applicationId) {
      await pool.query('DELETE FROM customer_applications WHERE id = $1', [applicationId]).catch(() => undefined);
    }
    if (orderSubmissionId) {
      await pool.query('DELETE FROM form_submissions WHERE id = $1', [orderSubmissionId]).catch(() => undefined);
    }
    await pool.end();
  }
});

test('application submissions survive receipt delivery failure and encrypt uploaded documents', async () => {
  const originalSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'test-only-session-secret-for-customer-applications';
  let used = false;
  const queries: { sql: string; values?: unknown[] }[] = [];
  const receiptUpdates: { status: unknown; attemptedAt: string }[] = [];
  const receiptHistory: { applicationId: unknown; source: unknown; status: unknown; attemptedAt: unknown }[] = [];
  const storedDocuments: { key: string; contentType: string; extension: string; size: number; encryptedContent: Buffer }[] = [];
  let sentApplicationNotification: CustomerApplicationSubmissionEmail | undefined;
  let receiptLockOwner: object | null = null;
  let releaseInitialReceipt: (() => void) | undefined;
  let markInitialReceiptStarted: (() => void) | undefined;
  const initialReceiptStarted = new Promise<void>((resolve) => { markInitialReceiptStarted = resolve; });
  const initialReceiptCanFinish = new Promise<void>((resolve) => { releaseInitialReceipt = resolve; });
  let releaseSuccessfulInitialReceipt: (() => void) | undefined;
  let markSuccessfulInitialReceiptStarted: (() => void) | undefined;
  const successfulInitialReceiptStarted = new Promise<void>((resolve) => {
    markSuccessfulInitialReceiptStarted = resolve;
  });
  const successfulInitialReceiptCanFinish = new Promise<void>((resolve) => {
    releaseSuccessfulInitialReceipt = resolve;
  });
  let adminRetrySendCount = 0;
  let successfulInitialReceiptCount = 0;
  let initialSubmissionCount = 0;
  let activeApplicationId = '1';
  const transaction = {
    query: async (sql: string, values?: unknown[]) => {
      queries.push({ sql, values });
      if (sql.includes('SELECT id::text AS id FROM customer_applications')) {
        return { rows: used ? [] : [{ id: activeApplicationId }], rowCount: used ? 0 : 1 };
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
  const createClient = () => {
    const owner = {};
    return {
      query: async (sql: string, values?: unknown[]) => {
        if (sql.includes('pg_try_advisory_lock')) {
          queries.push({ sql, values });
          if (receiptLockOwner) return { rows: [{ acquired: false }], rowCount: 1 };
          receiptLockOwner = owner;
          return { rows: [{ acquired: true }], rowCount: 1 };
        }
        if (sql.includes('pg_advisory_lock(')) {
          queries.push({ sql, values });
          if (!receiptLockOwner || receiptLockOwner === owner) receiptLockOwner = owner;
          return { rows: [], rowCount: 1 };
        }
        if (sql.includes('pg_advisory_unlock(')) {
          queries.push({ sql, values });
          if (receiptLockOwner === owner) receiptLockOwner = null;
          return { rows: [{ released: true }], rowCount: 1 };
        }
        return transaction.query(sql, values);
      },
      release: () => undefined,
    };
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
        return { rows: used ? [] : [{ id: activeApplicationId }], rowCount: used ? 0 : 1 };
      }
      if (sql.includes('customer_receipt_delivery_status')) {
        const attemptedAt = '2026-12-08T10:01:00.000Z';
        receiptUpdates.push({ status: values?.[0], attemptedAt });
        return { rows: [{ customer_receipt_attempted_at: attemptedAt }], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO customer_application_receipt_deliveries')) {
        receiptHistory.push({
          applicationId: values?.[0],
          source: values?.[1],
          status: values?.[2],
          attemptedAt: values?.[3],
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
    connect: async () => createClient(),
  } as unknown as Pool;

  const invite = await createCustomerApplicationInvite(pool, 123, 'landline-numbers');
  const token = new URL(invite.path, 'https://iptone.co.za').hash.slice(1);
  const accessToken = new URLSearchParams(token).get('token');
  assert.ok(accessToken);
  assert.match(invite.reference, /^IPT-\d{4}-000123$/);
  assert.match(invite.path, /^\/customer-application#token=[A-Za-z0-9_-]{43}$/);

  const applicationRouter = express();
  applicationRouter.use(express.json());
  applicationRouter.use('/api/customer-applications', createCustomerApplicationRouter(
    pool,
    undefined,
    async (submission) => {
      sentApplicationNotification = submission;
      initialSubmissionCount += 1;
      if (initialSubmissionCount === 1) {
        markInitialReceiptStarted?.();
        await initialReceiptCanFinish;
        throw new Error('Test-only SMTP delivery failure.');
      }
      markSuccessfulInitialReceiptStarted?.();
      await successfulInitialReceiptCanFinish;
      successfulInitialReceiptCount += 1;
      return { adminNotificationsSent: true, customerConfirmationSent: true };
    },
  ));
  applicationRouter.use('/api/admin/customer-applications', (request, _response, next) => {
    (request as Request & { authUser?: { role: 'admin' } }).authUser = { role: 'admin' };
    next();
  });
  applicationRouter.use('/api/admin/customer-applications', createAdminCustomerApplicationsRouter(
    pool,
    undefined,
    async () => {
      adminRetrySendCount += 1;
      return true;
    },
  ));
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

    const reopenedVerification = await fetch(`${origin}/api/customer-applications/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: accessToken, reference: invite.reference }),
    });
    assert.deepEqual(await reopenedVerification.json(), { valid: true });

    const form = new FormData();
    for (const [key, value] of Object.entries({
      token: accessToken,
      reference: invite.reference,
      applicantType: 'company',
      fullName: 'Morgan Example',
      email: 'morgan@example.test',
      phone: '0836000152',
      whatsappNumber: '0836000152',
      addressLine1: '10 Example Road',
      addressLine2: 'N/A',
      suburb: 'Hatfield',
      city: 'Pretoria',
      province: 'Gauteng',
      postalCode: '0083',
      country: 'South Africa',
      idDocumentType: 'id',
      idNumber: '9001015009087',
      companyName: 'Example Company',
      companyRegistrationNumber: '2026/000000/07',
      termsAccepted: 'true',
    })) form.append(key, value);
    const pdf = new Blob([Buffer.from('%PDF-1.4\nPrivate test file')], { type: 'application/pdf' });
    form.append('proofOfAddress', pdf, 'proof-of-address.pdf');
    form.append('idDocument', pdf, 'identity.pdf');
    form.append('companyRegistration', pdf, 'company-registration.pdf');

    const missingRequiredAddressLine = new FormData();
    for (const [key, value] of form.entries()) {
      if (key !== 'addressLine2') missingRequiredAddressLine.append(key, value);
    }
    const invalidSubmission = await fetch(`${origin}/api/customer-applications/submit`, {
      method: 'POST',
      body: missingRequiredAddressLine,
    });
    assert.equal(invalidSubmission.status, 400);

    const missingTermsAcceptance = new FormData();
    for (const [key, value] of form.entries()) {
      if (key !== 'termsAccepted') missingTermsAcceptance.append(key, value);
    }
    const termsRejectedSubmission = await fetch(`${origin}/api/customer-applications/submit`, {
      method: 'POST',
      body: missingTermsAcceptance,
    });
    assert.equal(termsRejectedSubmission.status, 400);
    assert.match((await termsRejectedSubmission.json()).error, /accept the Terms and Conditions/i);

    const submissionPromise = fetch(`${origin}/api/customer-applications/submit`, {
      method: 'POST',
      body: form,
    });
    await initialReceiptStarted;
    const overlappingRetry = await fetch(
      `${origin}/api/admin/customer-applications/1/receipt/resend`,
      { method: 'POST' },
    );
    assert.equal(overlappingRetry.status, 409);
    assert.deepEqual(await overlappingRetry.json(), {
      error: 'A customer receipt is already being sent for this application. Wait a moment and check the latest status before trying again.',
    });
    assert.equal(adminRetrySendCount, 0);
    releaseInitialReceipt?.();
    const submission = await submissionPromise;
    assert.equal(submission.status, 201);
    assert.deepEqual(await submission.json(), {
      submitted: true,
      reference: invite.reference,
      submittedAt: '2026-12-08T10:00:00.000Z',
      customerReceiptStatus: 'failed',
      customerReceiptAttemptedAt: '2026-12-08T10:01:00.000Z',
      adminNotificationsSent: false,
      customerConfirmationSent: false,
    });
    assert.deepEqual(receiptUpdates, [{
      status: 'failed',
      attemptedAt: '2026-12-08T10:01:00.000Z',
    }]);
    assert.deepEqual(receiptHistory, [{
      applicationId: '1',
      source: 'submission',
      status: 'failed',
      attemptedAt: '2026-12-08T10:01:00.000Z',
    }]);
    assert.equal(receiptLockOwner, null);
    assert.ok(
      queries.findIndex(({ sql }) => sql.includes('pg_advisory_lock('))
      < queries.findIndex(({ sql }) => sql === 'COMMIT'),
      'the initial receipt lock should be acquired before the completed application is committed',
    );
    assert.equal(sentApplicationNotification?.reference, invite.reference);
    assert.equal(sentApplicationNotification?.details.fullName, 'Morgan Example');
    assert.equal(sentApplicationNotification?.details.applicantType, 'company');
    assert.equal(sentApplicationNotification?.details.companyRegistrationNumber, '2026/000000/07');
    assert.equal(sentApplicationNotification?.details.idNumber, '9001015009087');
    assert.equal(sentApplicationNotification?.details.termsAccepted, true);
    assert.ok(sentApplicationNotification?.details.termsAcceptedAt);
    assert.equal(sentApplicationNotification?.details.termsUrl, 'https://iptone.co.za/terms-and-conditions');
    assert.deepEqual(sentApplicationNotification?.attachments.map(({ filename }) => filename), [
      'proof-of-address.pdf',
      'id-document.pdf',
      'company-registration.pdf',
    ]);
    assert.ok(sentApplicationNotification?.attachments.every(({ content }) => content.includes(Buffer.from('%PDF-1.4'))));
    assert.equal(storedDocuments.length, 3);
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

    activeApplicationId = '2';
    used = false;
    const successfulInvite = await createCustomerApplicationInvite(pool, 124, 'landline-numbers');
    const successfulToken = new URLSearchParams(new URL(successfulInvite.path, 'https://iptone.co.za').hash.slice(1))
      .get('token');
    assert.ok(successfulToken);
    const successfulForm = new FormData();
    for (const [key, value] of form.entries()) {
      successfulForm.append(
        key,
        key === 'token' ? successfulToken : key === 'reference' ? successfulInvite.reference : value,
      );
    }
    const successfulSubmissionPromise = fetch(`${origin}/api/customer-applications/submit`, {
      method: 'POST',
      body: successfulForm,
    });
    await successfulInitialReceiptStarted;
    const retryDuringInitialReceipt = await fetch(
      `${origin}/api/admin/customer-applications/2/receipt/resend`,
      { method: 'POST' },
    );
    assert.equal(retryDuringInitialReceipt.status, 409);
    assert.deepEqual(await retryDuringInitialReceipt.json(), {
      error: 'A customer receipt is already being sent for this application. Wait a moment and check the latest status before trying again.',
    });
    assert.equal(adminRetrySendCount, 0);
    releaseSuccessfulInitialReceipt?.();
    const successfulSubmission = await successfulSubmissionPromise;
    assert.equal(successfulSubmission.status, 201);
    const successfulSubmissionBody = await successfulSubmission.json() as {
      customerReceiptStatus: string;
      customerConfirmationSent: boolean;
    };
    assert.equal(successfulSubmissionBody.customerReceiptStatus, 'sent');
    assert.equal(successfulSubmissionBody.customerConfirmationSent, true);
    assert.equal(successfulInitialReceiptCount, 1);
    assert.equal(adminRetrySendCount, 0);
    assert.equal(receiptLockOwner, null);
  } finally {
    server.close();
    await once(server, 'close');
    if (originalSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSecret;
  }
});

test('admin reminder failure keeps a previously emailed application link valid', async () => {
  const statements: { sql: string; values?: unknown[] }[] = [];
  let eligible = true;
  let failDelivery = false;
  let linkLockOwner: object | null = null;
  const initialToken = Buffer.alloc(32, 7).toString('base64url');
  let activeTokenHash = crypto.createHash('sha256').update(initialToken).digest('hex');
  const initialExpiresAt = new Date(Date.now() + 60 * 60 * 1000);
  let activeExpiresAt = initialExpiresAt;
  let sentEmail: { email: string; reference: string; path: string; expiresAt: string; emailType?: string } | undefined;
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      statements.push({ sql, values });
      if (sql.includes('SELECT ca.token_hash, ca.expires_at')) {
        return {
          rows: [{ token_hash: activeTokenHash, expires_at: activeExpiresAt }],
          rowCount: 1,
        };
      }
      if (sql.includes('SELECT id FROM customer_applications')) {
        const isValid = values?.[0] === activeTokenHash && values?.[1] === 'IPT-2026-000123';
        return { rows: isValid ? [{ id: '123' }] : [], rowCount: isValid ? 1 : 0 };
      }
      if (values?.length === 4 && sql.includes('UPDATE customer_applications') && sql.includes('SET token_hash = $2, expires_at = $3')) {
        const canRestore = activeTokenHash === values?.[3];
        if (canRestore) {
          activeTokenHash = String(values?.[1]);
          activeExpiresAt = values?.[2] as Date;
        }
        return { rows: canRestore ? [{ id: '123' }] : [], rowCount: canRestore ? 1 : 0 };
      }
      if (sql.includes('INSERT INTO customer_application_link_deliveries')) {
        return { rows: [{ id: String(statements.length) }], rowCount: 1 };
      }
      if (sql.includes('UPDATE customer_applications ca')) {
        if (!eligible) return { rows: [], rowCount: 0 };
        activeTokenHash = String(values?.[1]);
        activeExpiresAt = values?.[2] as Date;
        return {
          rows: [{ id: '123', order_reference: 'IPT-2026-000123', submitted_email: 'customer@example.test' }],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    },
    connect: async () => {
      const owner = {};
      return {
        query: async (sql: string) => {
          if (sql.includes('pg_try_advisory_lock')) {
            if (linkLockOwner) return { rows: [{ acquired: false }], rowCount: 1 };
            linkLockOwner = owner;
            return { rows: [{ acquired: true }], rowCount: 1 };
          }
          if (sql.includes('pg_advisory_unlock')) {
            if (linkLockOwner === owner) linkLockOwner = null;
            return { rows: [{ released: true }], rowCount: 1 };
          }
          return { rows: [], rowCount: 0 };
        },
        release: () => undefined,
      };
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/customer-applications', createCustomerApplicationRouter(pool));
  app.use('/api/admin/customer-applications', (request, _response, next) => {
    (request as Request & { authUser?: { role: 'admin' } }).authUser = { role: 'admin' };
    next();
  });
  app.use('/api/admin/customer-applications', createAdminCustomerApplicationsRouter(
    pool,
    async (email, invite) => {
      sentEmail = { email, ...invite };
      if (failDelivery) throw new Error('Test-only email delivery failure.');
    },
  ));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;
  const verifyToken = async (token: string) => {
    const verification = await fetch(`${origin}/api/customer-applications/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, reference: 'IPT-2026-000123' }),
    });
    return (await verification.json() as { valid: boolean }).valid;
  };

  try {
    assert.equal(await verifyToken(initialToken), true);

    const response = await fetch(`${origin}/api/admin/customer-applications/123/resend`, { method: 'POST' });
    assert.equal(response.status, 200);
    const body = await response.json() as Record<string, unknown>;
    assert.deepEqual(body, {
      sent: true,
      reference: 'IPT-2026-000123',
      expiresAt: sentEmail?.expiresAt,
    });
    assert.equal(sentEmail?.email, 'customer@example.test');
    assert.equal(sentEmail?.reference, 'IPT-2026-000123');
    assert.equal(sentEmail?.emailType, 'replacement');
    assert.match(sentEmail?.path || '', /^\/customer-application#token=[A-Za-z0-9_-]{43}$/);
    assert.equal(Object.hasOwn(body, 'token'), false);

    const update = statements.find((statement) => statement.sql.includes('UPDATE customer_applications ca'));
    assert.ok(update);
    const token = new URL(sentEmail!.path, 'https://iptone.co.za').hash.slice(1).replace(/^token=/, '');
    assert.equal(update.values?.[1], crypto.createHash('sha256').update(token).digest('hex'));
    assert.equal(await verifyToken(token), true);
    assert.ok((update.values?.[2] as Date).getTime() > Date.now());
    const deliveryInsert = statements.find((statement) => statement.sql.includes('INSERT INTO customer_application_link_deliveries'));
    assert.deepEqual(deliveryInsert?.values, ['123', 'admin']);
    assert.doesNotMatch(deliveryInsert?.sql || '', /token/i);
    assert.ok(statements.some((statement) => statement.sql.includes("SET delivery_status = 'sent'")));

    eligible = false;
    const denied = await fetch(`${origin}/api/admin/customer-applications/123/resend`, { method: 'POST' });
    assert.equal(denied.status, 409);
    assert.equal(sentEmail?.reference, 'IPT-2026-000123');

    eligible = true;
    failDelivery = true;
    const priorToken = new URL(sentEmail!.path, 'https://iptone.co.za').hash.slice(1).replace(/^token=/, '');
    const priorExpiresAt = activeExpiresAt;
    assert.equal(await verifyToken(priorToken), true);
    const failedDelivery = await fetch(`${origin}/api/admin/customer-applications/123/remind`, { method: 'POST' });
    assert.equal(failedDelivery.status, 502);
    const failureBody = await failedDelivery.text();
    assert.match(failureBody, /email could not be delivered/i);
    assert.match(failureBody, /previous link remains valid/i);
    const failedToken = new URL(sentEmail!.path, 'https://iptone.co.za').hash.slice(1).replace(/^token=/, '');
    assert.doesNotMatch(failureBody, new RegExp(failedToken));
    assert.equal(sentEmail?.emailType, 'reminder');
    assert.equal(await verifyToken(priorToken), true);
    assert.equal(await verifyToken(failedToken), false);
    assert.equal(activeTokenHash, crypto.createHash('sha256').update(priorToken).digest('hex'));
    assert.equal(activeExpiresAt, priorExpiresAt);
    assert.equal(statements.filter((statement) => statement.sql.includes('UPDATE customer_applications ca')).length, 3);
    assert.equal(statements.filter((statement) => statement.sql.includes('INSERT INTO customer_application_link_deliveries')).length, 2);
    assert.equal(statements.filter((statement) =>
      statement.sql.includes('INSERT INTO customer_application_link_deliveries'),
    )[1].values?.[1], 'admin');

    assert.equal((await fetch(`${origin}/api/admin/customer-applications/123/resend`, { method: 'POST' })).status, 502);
    assert.equal((await fetch(`${origin}/api/admin/customer-applications/123/resend`, { method: 'POST' })).status, 502);
    const statementsBeforeRateLimit = statements.length;
    const rateLimited = await fetch(`${origin}/api/admin/customer-applications/123/resend`, { method: 'POST' });
    assert.equal(rateLimited.status, 429);
    assert.equal(statements.length, statementsBeforeRateLimit);
  } finally {
    server.close();
    await once(server, 'close');
  }
});

test('admin can send a reminder email only for a pending, unexpired application', async () => {
  let eligible = true;
  let activeTokenHash: string | null = crypto.createHash('sha256').update('previous-reminder-token').digest('hex');
  let activeExpiresAt = new Date(Date.now() + 60 * 60 * 1000);
  let lockOwner: object | null = null;
  let sendCount = 0;
  let releaseReminderEmail: (() => void) | undefined;
  let markReminderEmailStarted: (() => void) | undefined;
  const reminderEmailStarted = new Promise<void>((resolve) => { markReminderEmailStarted = resolve; });
  const reminderEmailCanFinish = new Promise<void>((resolve) => { releaseReminderEmail = resolve; });
  const statements: { sql: string; values?: unknown[] }[] = [];
  let sentEmail: {
    email: string;
    reference: string;
    path: string;
    expiresAt: string;
    emailType?: string;
  } | undefined;
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      statements.push({ sql, values });
      if (sql.includes('SELECT ca.token_hash, ca.expires_at')) {
        return { rows: [{ token_hash: activeTokenHash, expires_at: activeExpiresAt }], rowCount: 1 };
      }
      if (sql.includes('UPDATE customer_applications ca')) {
        activeTokenHash = String(values?.[1]);
        activeExpiresAt = values?.[2] as Date;
        return eligible
          ? { rows: [{ order_reference: 'IPT-2026-000789', submitted_email: 'customer@example.test' }], rowCount: 1 }
          : { rows: [], rowCount: 0 };
      }
      if (sql.includes('INSERT INTO customer_application_link_deliveries')) {
        return { rows: [{ id: 'reminder-attempt-1' }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    connect: async () => {
      const owner = {};
      return {
        query: async (sql: string) => {
          if (sql.includes('pg_try_advisory_lock')) {
            if (lockOwner) return { rows: [{ acquired: false }], rowCount: 1 };
            lockOwner = owner;
            return { rows: [{ acquired: true }], rowCount: 1 };
          }
          if (sql.includes('pg_advisory_unlock')) {
            if (lockOwner === owner) lockOwner = null;
            return { rows: [{ released: true }], rowCount: 1 };
          }
          return { rows: [], rowCount: 0 };
        },
        release: () => undefined,
      };
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/admin/customer-applications', (request, _response, next) => {
    (request as Request & { authUser?: { role: 'admin' } }).authUser = { role: 'admin' };
    next();
  });
  app.use('/api/admin/customer-applications', createAdminCustomerApplicationsRouter(
    pool,
    async (email, invite) => {
      sendCount += 1;
      sentEmail = { email, ...invite };
      markReminderEmailStarted?.();
      await reminderEmailCanFinish;
    },
  ));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;

  try {
    const reminderPromise = fetch(`${origin}/api/admin/customer-applications/789/remind`, { method: 'POST' });
    await reminderEmailStarted;
    const overlappingReminder = await fetch(`${origin}/api/admin/customer-applications/789/remind`, { method: 'POST' });
    assert.equal(overlappingReminder.status, 409);
    assert.deepEqual(await overlappingReminder.json(), {
      error: 'Another customer application link email is already being sent. Wait for it to finish before requesting another.',
    });
    assert.equal(sendCount, 1);
    assert.equal(statements.filter((statement) => statement.sql.includes('UPDATE customer_applications ca')).length, 1);
    assert.equal(statements.filter((statement) => statement.sql.includes('INSERT INTO customer_application_link_deliveries')).length, 1);
    releaseReminderEmail?.();
    const response = await reminderPromise;
    assert.equal(response.status, 200);
    assert.equal(sentEmail?.email, 'customer@example.test');
    assert.equal(sentEmail?.reference, 'IPT-2026-000789');
    assert.equal(sentEmail?.emailType, 'reminder');
    assert.match(sentEmail?.path || '', /^\/customer-application#token=[A-Za-z0-9_-]{43}$/);
    assert.ok(new Date(sentEmail!.expiresAt).getTime() > Date.now());
    const token = new URL(sentEmail!.path, 'https://iptone.co.za').hash.slice(1).replace(/^token=/, '');
    const update = statements.find((statement) => statement.sql.includes('UPDATE customer_applications ca'));
    const sentTokenHash = crypto.createHash('sha256').update(token).digest('hex');
    assert.equal(update?.values?.[1], sentTokenHash);
    assert.equal(activeTokenHash, sentTokenHash);
    assert.equal(lockOwner, null);
    assert.deepEqual(
      statements.find((statement) => statement.sql.includes('INSERT INTO customer_application_link_deliveries'))?.values,
      ['789', 'admin'],
    );

    eligible = false;
    const denied = await fetch(`${origin}/api/admin/customer-applications/789/remind`, { method: 'POST' });
    assert.equal(denied.status, 409);
  } finally {
    server.close();
    await once(server, 'close');
  }
});

test('customer replacement and admin reminder cannot invalidate each other while email delivery is delayed', async () => {
  const statements: { sql: string; values?: unknown[] }[] = [];
  let lockOwner: object | null = null;
  let customerQueueLockOwner: object | null = null;
  let activeTokenHash: string | null = null;
  let sendCount = 0;
  let releaseEmail: (() => void) | undefined;
  let markEmailStarted: (() => void) | undefined;
  const emailStarted = new Promise<void>((resolve) => { markEmailStarted = resolve; });
  const emailCanFinish = new Promise<void>((resolve) => { releaseEmail = resolve; });
  let sentEmail: { email: string; reference: string; path: string; expiresAt: string } | undefined;
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      statements.push({ sql, values });
      if (sql.includes('SELECT ca.id::text AS id')) {
        return { rows: [{ id: '789' }], rowCount: 1 };
      }
      if (sql.includes('UPDATE customer_applications ca')) {
        const isCustomerReplacement = sql.includes('SET token_hash = $3');
        activeTokenHash = String(values?.[isCustomerReplacement ? 2 : 1]);
        return {
          rows: [{
            id: '789',
            order_reference: 'IPT-2026-000789',
            submitted_email: 'customer@example.test',
          }],
          rowCount: 1,
        };
      }
      if (sql.includes('INSERT INTO customer_application_link_deliveries')) {
        return { rows: [{ id: 'replacement-attempt-1' }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    connect: async () => {
      const owner = {};
      return {
        query: async (sql: string, values?: unknown[]) => {
          if (sql.includes('pg_advisory_lock(')) {
            if (sql.includes('customer-queue')) customerQueueLockOwner = owner;
            else lockOwner = owner;
            return { rows: [], rowCount: 1 };
          }
          if (sql.includes('pg_try_advisory_lock')) {
            if (lockOwner) return { rows: [{ acquired: false }], rowCount: 1 };
            lockOwner = owner;
            return { rows: [{ acquired: true }], rowCount: 1 };
          }
          if (sql.includes('pg_advisory_unlock')) {
            if (sql.includes('customer-queue')) {
              if (customerQueueLockOwner === owner) customerQueueLockOwner = null;
            } else if (lockOwner === owner) lockOwner = null;
            return { rows: [{ released: true }], rowCount: 1 };
          }
          return pool.query(sql, values);
        },
        release: () => undefined,
      };
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/customer-applications', createCustomerApplicationRouter(
    pool,
    async (email, invite) => {
      sendCount += 1;
      sentEmail = { email, ...invite };
      markEmailStarted?.();
      await emailCanFinish;
    },
  ));
  app.use('/api/admin/customer-applications', (request, _response, next) => {
    (request as Request & { authUser?: { role: 'admin' } }).authUser = { role: 'admin' };
    next();
  });
  app.use('/api/admin/customer-applications', createAdminCustomerApplicationsRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;

  try {
    const customerReplacement = fetch(`${origin}/api/customer-applications/replacement`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference: 'IPT-2026-000789', email: 'customer@example.test' }),
    });
    await emailStarted;

    const overlappingReminder = await fetch(`${origin}/api/admin/customer-applications/789/remind`, {
      method: 'POST',
    });
    assert.equal(overlappingReminder.status, 409);
    assert.deepEqual(await overlappingReminder.json(), {
      error: 'Another customer application link email is already being sent. Wait for it to finish before requesting another.',
    });
    assert.equal(sendCount, 1);
    assert.equal(statements.filter((statement) => statement.sql.includes('UPDATE customer_applications ca')).length, 1);
    assert.equal(statements.filter((statement) => statement.sql.includes('INSERT INTO customer_application_link_deliveries')).length, 1);

    releaseEmail?.();
    const replacementResponse = await customerReplacement;
    assert.equal(replacementResponse.status, 202);
    assert.equal(sentEmail?.email, 'customer@example.test');
    assert.equal(sentEmail?.reference, 'IPT-2026-000789');
    assert.match(sentEmail?.path || '', /^\/customer-application#token=[A-Za-z0-9_-]{43}$/);
    const sentToken = new URL(sentEmail!.path, 'https://iptone.co.za').hash.slice(1).replace(/^token=/, '');
    assert.equal(activeTokenHash, crypto.createHash('sha256').update(sentToken).digest('hex'));
    assert.equal(lockOwner, null);
    assert.equal(sendCount, 1);
  } finally {
    releaseEmail?.();
    server.close();
    await once(server, 'close');
  }
});

test('customer replacement does not invalidate a delayed admin reminder that started first', async () => {
  const statements: { sql: string; values?: unknown[] }[] = [];
  let lockOwner: object | null = null;
  let customerQueueLockOwner: object | null = null;
  let activeTokenHash = crypto.createHash('sha256').update('previous active token').digest('hex');
  let sentEmail: { email: string; reference: string; path: string; expiresAt: string; emailType?: string } | undefined;
  let customerEmailAttempts = 0;
  let markEmailStarted: (() => void) | undefined;
  let releaseEmail: (() => void) | undefined;
  const emailStarted = new Promise<void>((resolve) => { markEmailStarted = resolve; });
  const emailCanFinish = new Promise<void>((resolve) => { releaseEmail = resolve; });
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      statements.push({ sql, values });
      if (sql.includes('SELECT ca.id::text AS id')) {
        return { rows: [{ id: '789' }], rowCount: 1 };
      }
      if (sql.includes('SELECT ca.token_hash, ca.expires_at')) {
        return { rows: [{ token_hash: activeTokenHash, expires_at: new Date(Date.now() + 60_000) }], rowCount: 1 };
      }
      if (sql.includes('UPDATE customer_applications ca')) {
        activeTokenHash = String(values?.[1]);
        return {
          rows: [{ order_reference: 'IPT-2026-000789', submitted_email: 'customer@example.test' }],
          rowCount: 1,
        };
      }
      if (sql.includes('INSERT INTO customer_application_link_deliveries')) {
        return { rows: [{ id: 'admin-reminder-attempt-1' }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    connect: async () => {
      const owner = {};
      return {
        query: async (sql: string, values?: unknown[]) => {
          statements.push({ sql, values });
          if (sql.includes('pg_advisory_lock(')) {
            if (sql.includes('customer-queue')) customerQueueLockOwner = owner;
            else lockOwner = owner;
            return { rows: [], rowCount: 1 };
          }
          if (sql.includes('pg_try_advisory_lock')) {
            if (lockOwner) return { rows: [{ acquired: false }], rowCount: 1 };
            lockOwner = owner;
            return { rows: [{ acquired: true }], rowCount: 1 };
          }
          if (sql.includes('pg_advisory_unlock')) {
            if (sql.includes('customer-queue')) {
              if (customerQueueLockOwner === owner) customerQueueLockOwner = null;
            } else if (lockOwner === owner) lockOwner = null;
            return { rows: [{ released: true }], rowCount: 1 };
          }
          return pool.query(sql, values);
        },
        release: () => undefined,
      };
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/customer-applications', createCustomerApplicationRouter(pool, async () => {
    customerEmailAttempts += 1;
    throw new Error('The customer replacement must not send while the admin reminder is active.');
  }));
  app.use('/api/admin/customer-applications', (request, _response, next) => {
    (request as Request & { authUser?: { role: 'admin' } }).authUser = { role: 'admin' };
    next();
  });
  app.use('/api/admin/customer-applications', createAdminCustomerApplicationsRouter(
    pool,
    async (email, invite) => {
      sentEmail = { email, ...invite };
      markEmailStarted?.();
      await emailCanFinish;
    },
  ));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;

  try {
    const reminderRequest = fetch(`${origin}/api/admin/customer-applications/789/remind`, { method: 'POST' });
    await emailStarted;

    const replacementResponse = await fetch(`${origin}/api/customer-applications/replacement`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference: 'IPT-2026-000789', email: 'customer@example.test' }),
    });
    assert.equal(replacementResponse.status, 202);
    assert.equal(sentEmail?.emailType, 'reminder');
    assert.equal(sentEmail?.email, 'customer@example.test');
    assert.equal(customerEmailAttempts, 0);
    assert.equal(statements.filter((statement) => statement.sql.includes('UPDATE customer_applications ca')).length, 1);
    assert.equal(statements.filter((statement) =>
      statement.sql.includes('INSERT INTO customer_application_link_deliveries'),
    ).length, 1);

    releaseEmail?.();
    const reminderResponse = await reminderRequest;
    assert.equal(reminderResponse.status, 200);
    assert.equal((await reminderResponse.json()).sent, true);
    const reminderToken = new URL(sentEmail!.path, 'https://iptone.co.za').hash
      .slice(1)
      .replace(/^token=/, '');
    assert.equal(activeTokenHash, crypto.createHash('sha256').update(reminderToken).digest('hex'));
    assert.equal(lockOwner, null);
    assert.equal(customerQueueLockOwner, null);
  } finally {
    releaseEmail?.();
    server.close();
    await once(server, 'close');
  }
});

test('customer replacement requests queue behind each other and deliver the final active link', async () => {
  const statements: { sql: string; values?: unknown[] }[] = [];
  let lockOwner: object | null = null;
  let customerQueueLockOwner: object | null = null;
  const queuedCustomerLockWaiters: (() => void)[] = [];
  let activeTokenHash: string | null = crypto.createHash('sha256').update('previous active token').digest('hex');
  const sentEmails: {
    email: string;
    reference: string;
    path: string;
    expiresAt: string;
    emailType?: 'initial' | 'replacement' | 'reminder';
  }[] = [];
  const deliveryStatuses: string[] = [];
  let firstEmailStarted: (() => void) | undefined;
  let secondEmailStarted: (() => void) | undefined;
  let secondRequestQueued: (() => void) | undefined;
  let releaseFirstEmail: (() => void) | undefined;
  let releaseSecondEmail: (() => void) | undefined;
  const firstEmailHasStarted = new Promise<void>((resolve) => { firstEmailStarted = resolve; });
  const secondEmailHasStarted = new Promise<void>((resolve) => { secondEmailStarted = resolve; });
  const secondRequestIsQueued = new Promise<void>((resolve) => { secondRequestQueued = resolve; });
  const firstEmailCanFinish = new Promise<void>((resolve) => { releaseFirstEmail = resolve; });
  const secondEmailCanFinish = new Promise<void>((resolve) => { releaseSecondEmail = resolve; });
  let deliveryAttempt = 0;

  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      statements.push({ sql, values });
      if (sql.includes('SELECT ca.id::text AS id')) {
        return { rows: [{ id: '789' }], rowCount: 1 };
      }
      if (sql.includes('SELECT ca.token_hash, ca.expires_at')) {
        return { rows: [{ token_hash: activeTokenHash, expires_at: new Date(Date.now() + 60_000) }], rowCount: 1 };
      }
      if (sql.includes('UPDATE customer_applications ca')) {
        activeTokenHash = String(values?.[1]);
        return {
          rows: [{ order_reference: 'IPT-2026-000789', submitted_email: 'customer@example.test' }],
          rowCount: 1,
        };
      }
      if (sql.includes('INSERT INTO customer_application_link_deliveries')) {
        deliveryAttempt += 1;
        return { rows: [{ id: `replacement-attempt-${deliveryAttempt}` }], rowCount: 1 };
      }
      if (sql.includes("SET delivery_status = 'sent'")) {
        deliveryStatuses.push('sent');
        return { rows: [], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
    connect: async () => {
      const owner = {};
      return {
        query: async (sql: string, values?: unknown[]) => {
          statements.push({ sql, values });
          if (sql.includes('pg_advisory_lock(')) {
            if (sql.includes('customer-queue') && customerQueueLockOwner) {
              secondRequestQueued?.();
              await new Promise<void>((resolve) => {
                queuedCustomerLockWaiters.push(() => {
                  customerQueueLockOwner = owner;
                  resolve();
                });
              });
            } else if (sql.includes('customer-queue')) {
              customerQueueLockOwner = owner;
            } else {
              lockOwner = owner;
            }
            return { rows: [], rowCount: 1 };
          }
          if (sql.includes('pg_try_advisory_lock')) {
            if (lockOwner) return { rows: [{ acquired: false }], rowCount: 1 };
            lockOwner = owner;
            return { rows: [{ acquired: true }], rowCount: 1 };
          }
          if (sql.includes('pg_advisory_unlock')) {
            if (sql.includes('customer-queue')) {
              const released = customerQueueLockOwner === owner;
              if (released) {
                const nextWaiter = queuedCustomerLockWaiters.shift();
                if (nextWaiter) nextWaiter();
                else customerQueueLockOwner = null;
              }
              return { rows: [{ released }], rowCount: 1 };
            }
            const released = lockOwner === owner;
            if (released) lockOwner = null;
            return { rows: [{ released }], rowCount: 1 };
          }
          if (sql.includes('UPDATE customer_applications ca')) {
            activeTokenHash = String(values?.[2]);
            return {
              rows: [{
                id: '789',
                order_reference: 'IPT-2026-000789',
                submitted_email: 'customer@example.test',
              }],
              rowCount: 1,
            };
          }
          if (sql.includes('INSERT INTO customer_application_link_deliveries')) {
            deliveryAttempt += 1;
            return { rows: [{ id: `replacement-attempt-${deliveryAttempt}` }], rowCount: 1 };
          }
          if (sql.includes("SET delivery_status = 'sent'")) {
            deliveryStatuses.push('sent');
            return { rows: [], rowCount: 1 };
          }
          return { rows: [], rowCount: 0 };
        },
        release: () => undefined,
      };
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/customer-applications', createCustomerApplicationRouter(
    pool,
    async (email, invite) => {
      sentEmails.push({ email, ...invite });
      if (sentEmails.length === 1) {
        firstEmailStarted?.();
        await firstEmailCanFinish;
      } else {
        secondEmailStarted?.();
        await secondEmailCanFinish;
      }
    },
  ));
  app.use('/api/admin/customer-applications', (request, _response, next) => {
    (request as Request & { authUser?: { role: 'admin' } }).authUser = { role: 'admin' };
    next();
  });
  app.use('/api/admin/customer-applications', createAdminCustomerApplicationsRouter(
    pool,
    async (email, invite) => {
      sentEmails.push({ email, ...invite });
      firstEmailStarted?.();
      await firstEmailCanFinish;
    },
  ));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;
  const request = () => fetch(`${origin}/api/customer-applications/replacement`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reference: 'IPT-2026-000789', email: 'customer@example.test' }),
  });
  try {
    const firstRequest = request();
    await firstEmailHasStarted;
    const secondRequest = request();
    await secondRequestIsQueued;
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].emailType, undefined);
    assert.equal(statements.filter((statement) =>
      statement.sql.includes('UPDATE customer_applications ca'),
    ).length, 1);

    releaseFirstEmail?.();
    const firstResponse = await firstRequest;
    await secondEmailHasStarted;
    let secondResponseReceived = false;
    void secondRequest.then(() => { secondResponseReceived = true; });
    assert.equal(secondResponseReceived, false);

    releaseSecondEmail?.();
    const secondResponse = await secondRequest;
    const acknowledgement = {
      message: 'If the details match a pending application, we’ll email a replacement link. If it does not arrive, contact IPT One.',
    };
    assert.equal(firstResponse.status, 202);
    assert.deepEqual(await firstResponse.json(), acknowledgement);
    assert.equal(secondResponse.status, 202);
    assert.deepEqual(await secondResponse.json(), acknowledgement);
    assert.equal(sentEmails.length, 2);
    assert.deepEqual(sentEmails.map(({ email, reference, emailType }) => ({ email, reference, emailType })), [
      { email: 'customer@example.test', reference: 'IPT-2026-000789', emailType: undefined },
      { email: 'customer@example.test', reference: 'IPT-2026-000789', emailType: undefined },
    ]);

    const finalToken = new URL(sentEmails[1].path, 'https://iptone.co.za').hash
      .slice(1)
      .replace(/^token=/, '');
    assert.equal(activeTokenHash, crypto.createHash('sha256').update(finalToken).digest('hex'));
    assert.equal(deliveryStatuses.length, 2);
    assert.equal(lockOwner, null);
    assert.equal(customerQueueLockOwner, null);
  } finally {
    releaseFirstEmail?.();
    releaseSecondEmail?.();
    server.close();
    await once(server, 'close');
  }
});

test('admin receipt resend rejects overlapping retries and records results with saved documents', async () => {
  const originalSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'test-only-session-secret-for-customer-applications';
  const details = {
    applicantType: 'individual',
    fullName: 'Receipt Customer',
    email: 'receipt@example.test',
    phone: '0836000152',
    whatsappNumber: '0836000152',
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
    termsAccepted: true,
    termsAcceptedAt: '2026-12-15T12:00:00.000Z',
    termsUrl: 'https://iptone.co.za/terms-and-conditions',
  };
  const encryptionKey = crypto.createHash('sha256')
    .update('iptone-customer-application-v1:test-only-session-secret-for-customer-applications')
    .digest();
  const encrypt = (contents: Buffer) => {
    const iv = Buffer.alloc(12, 3);
    const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey, iv);
    const encrypted = Buffer.concat([cipher.update(contents), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
  };
  const encryptedDetails = (() => {
    const iv = Buffer.alloc(12, 2);
    const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey, iv);
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(details), 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
  })();
  const documentContents = Buffer.from('%PDF-1.4\nSaved application document');
  const statements: { sql: string; values?: unknown[] }[] = [];
  const receiptUpdates: { status: unknown; attemptedAt: string }[] = [];
  const receiptHistory: { applicationId: unknown; source: unknown; status: unknown; attemptedAt: unknown }[] = [];
  const attempts = ['2026-12-17T10:00:00.000Z', '2026-12-17T10:05:00.000Z'];
  let shouldSend = true;
  let sendCount = 0;
  let receiptLockOwner: object | null = null;
  let releaseFirstSend: (() => void) | undefined;
  let markFirstSendStarted: (() => void) | undefined;
  const firstSendStarted = new Promise<void>((resolve) => { markFirstSendStarted = resolve; });
  const firstSendCanFinish = new Promise<void>((resolve) => { releaseFirstSend = resolve; });
  let sentSubmission: CustomerApplicationSubmissionEmail | undefined;
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      statements.push({ sql, values });
      if (sql.includes('FROM customer_application_documents')) {
        return {
          rows: [{
            document_key: 'proofOfAddress',
            content_type: 'application/pdf',
            extension: 'pdf',
            encrypted_content: encrypt(documentContents),
          }],
          rowCount: 1,
        };
      }
      if (sql.includes('FROM customer_applications') && sql.includes('submitted_at IS NOT NULL')) {
        return values?.[0] === '123'
          ? { rows: [{ order_reference: 'IPT-2026-000123', application_data_encrypted: encryptedDetails }], rowCount: 1 }
          : { rows: [], rowCount: 0 };
      }
      if (sql.includes('SET customer_receipt_delivery_status')) {
        const attemptedAt = attempts[receiptUpdates.length];
        receiptUpdates.push({ status: values?.[0], attemptedAt });
        return { rows: [{ customer_receipt_attempted_at: attemptedAt }], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO customer_application_receipt_deliveries')) {
        receiptHistory.push({
          applicationId: values?.[0],
          source: values?.[1],
          status: values?.[2],
          attemptedAt: values?.[3],
        });
        return { rows: [], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
    connect: async () => {
      const owner = {};
      return {
        query: async (sql: string) => {
          if (sql.includes('pg_try_advisory_lock')) {
            if (receiptLockOwner) return { rows: [{ acquired: false }], rowCount: 1 };
            receiptLockOwner = owner;
            return { rows: [{ acquired: true }], rowCount: 1 };
          }
          if (sql.includes('pg_advisory_unlock')) {
            if (receiptLockOwner === owner) receiptLockOwner = null;
            return { rows: [{ released: true }], rowCount: 1 };
          }
          return { rows: [], rowCount: 0 };
        },
        release: () => undefined,
      };
    },
  } as unknown as Pool;
  const app = express();
  app.use('/api/admin/customer-applications', (request, _response, next) => {
    (request as Request & { authUser?: { role: 'admin' } }).authUser = { role: 'admin' };
    next();
  });
  app.use('/api/admin/customer-applications', createAdminCustomerApplicationsRouter(
    pool,
    undefined,
    async (submission) => {
      sendCount += 1;
      sentSubmission = submission;
      if (sendCount === 1) {
        markFirstSendStarted?.();
        await firstSendCanFinish;
      }
      return shouldSend;
    },
  ));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;

  try {
    const firstSend = fetch(`${origin}/api/admin/customer-applications/123/receipt/resend`, { method: 'POST' });
    await firstSendStarted;
    const overlapping = await fetch(`${origin}/api/admin/customer-applications/123/receipt/resend`, { method: 'POST' });
    assert.equal(overlapping.status, 409);
    assert.deepEqual(await overlapping.json(), {
      error: 'A customer receipt is already being sent for this application. Wait a moment and check the latest status before trying again.',
    });
    assert.equal(sendCount, 1);
    releaseFirstSend?.();
    const sent = await firstSend;
    assert.equal(sent.status, 200);
    assert.deepEqual(await sent.json(), {
      sent: true,
      customerReceiptStatus: 'sent',
      customerReceiptAttemptedAt: attempts[0],
    });
    assert.equal(sentSubmission?.reference, 'IPT-2026-000123');
    assert.deepEqual(sentSubmission?.details, details);
    assert.deepEqual(sentSubmission?.attachments.map(({ filename, contentType, content }) => ({
      filename,
      contentType,
      content,
    })), [{
      filename: 'proof-of-address.pdf',
      contentType: 'application/pdf',
      content: documentContents,
    }]);

    shouldSend = false;
    const failed = await fetch(`${origin}/api/admin/customer-applications/123/receipt/resend`, { method: 'POST' });
    assert.equal(failed.status, 502);
    assert.deepEqual(await failed.json(), {
      error: 'The completed-application receipt could not be sent. The latest delivery result was recorded as failed.',
      customerReceiptStatus: 'failed',
      customerReceiptAttemptedAt: attempts[1],
    });
    assert.deepEqual(receiptUpdates, [
      { status: 'sent', attemptedAt: attempts[0] },
      { status: 'failed', attemptedAt: attempts[1] },
    ]);
    assert.deepEqual(receiptHistory, [
      { applicationId: '123', source: 'admin_resend', status: 'sent', attemptedAt: attempts[0] },
      { applicationId: '123', source: 'admin_resend', status: 'failed', attemptedAt: attempts[1] },
    ]);

    const pending = await fetch(`${origin}/api/admin/customer-applications/124/receipt/resend`, { method: 'POST' });
    assert.equal(pending.status, 409);
    assert.equal(sendCount, 2);
    assert.equal(receiptUpdates.length, 2);
    assert.equal(statements.filter(({ sql }) => /^(UPDATE|DELETE|INSERT) customer_application_documents/i.test(sql.trim())).length, 0);
    const applicationUpdates = statements.filter(({ sql }) => /^\s*UPDATE customer_applications/i.test(sql));
    assert.equal(applicationUpdates.length, 2);
    assert.ok(applicationUpdates.every(({ sql }) => sql.includes('SET customer_receipt_delivery_status')));
  } finally {
    server.close();
    await once(server, 'close');
    if (originalSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSecret;
  }
});

test('receipt outcomes and attempt times persist in the database and admin views', {
  skip: !process.env.DATABASE_URL,
}, async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const originalSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'test-only-session-secret-for-customer-applications';
  const suffix = crypto.randomUUID();
  const applications: { id: string; orderSubmissionId: string; reference: string; status: 'sent' | 'failed' }[] = [];
  const receiptDetails = {
    applicantType: 'individual',
    fullName: 'Receipt Persistence Test',
    email: `receipt-${suffix}@example.test`,
    phone: '0836000152',
    whatsappNumber: '0836000152',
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
    termsAccepted: true,
    termsAcceptedAt: '2026-12-17T10:00:00.000Z',
    termsUrl: 'https://iptone.co.za/terms-and-conditions',
  };
  const encryptionKey = crypto.createHash('sha256')
    .update(`iptone-customer-application-v1:${process.env.SESSION_SECRET}`)
    .digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey, iv);
  const encryptedPayload = Buffer.concat([
    cipher.update(JSON.stringify(receiptDetails), 'utf8'),
    cipher.final(),
  ]);
  const encryptedData = Buffer.concat([
    iv,
    cipher.getAuthTag(),
    encryptedPayload,
  ]).toString('base64');
  const app = express();
  app.use('/api/admin/customer-applications', (request, _response, next) => {
    (request as Request & { authUser?: { role: 'admin' } }).authUser = { role: 'admin' };
    next();
  });
  app.use('/api/admin/customer-applications', createAdminCustomerApplicationsRouter(
    pool,
    undefined,
    async (submission) => submission.reference.endsWith('-sent'),
  ));
  const server = app.listen(0, '127.0.0.1');
  const serverReady = once(server, 'listening');

  try {
    await serverReady;
    const migrationSql = await readFile(
      new URL('../db/migrations/20261217_customer_application_receipt_delivery.sql', import.meta.url),
      'utf8',
    );
    const existingReceiptColumns = await pool.query<{ column_name: string }>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = current_schema()
         AND table_name = 'customer_applications'
         AND column_name = ANY($1::text[])`,
      [['customer_receipt_delivery_status', 'customer_receipt_attempted_at']],
    );
    if (existingReceiptColumns.rowCount === 0) await pool.query(migrationSql);
    const migratedReceiptColumns = await pool.query<{ column_name: string }>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = current_schema()
         AND table_name = 'customer_applications'
         AND column_name = ANY($1::text[])
       ORDER BY column_name`,
      [['customer_receipt_attempted_at', 'customer_receipt_delivery_status']],
    );
    assert.deepEqual(migratedReceiptColumns.rows.map(({ column_name }) => column_name), [
      'customer_receipt_attempted_at',
      'customer_receipt_delivery_status',
    ]);

    for (const status of ['sent', 'failed'] as const) {
      const reference = `TEST-${suffix}-${status}`;
      const order = await pool.query<{ id: string }>(
        `INSERT INTO form_submissions
           (capture_token, form_name, source_path, submitted_email, fields, channel, delivery_status)
         VALUES ($1, 'Customer receipt persistence test', '/test/customer-application', $2, '{}'::jsonb, 'order_email', 'sent')
         RETURNING id::text AS id`,
        [crypto.randomUUID(), receiptDetails.email],
      );
      const orderSubmissionId = order.rows[0].id;
      const inserted = await pool.query<{ id: string }>(
        `INSERT INTO customer_applications
           (order_submission_id, order_reference, form_key, token_hash, expires_at,
            application_data_encrypted, submitted_at)
         VALUES ($1, $2, 'test-customer-application', $3, NOW() + INTERVAL '1 day', $4, NOW())
         RETURNING id::text AS id`,
        [
          orderSubmissionId,
          reference,
          crypto.createHash('sha256').update(`${reference}-${suffix}`).digest('hex'),
          encryptedData,
        ],
      );
      applications.push({ id: inserted.rows[0].id, orderSubmissionId, reference, status });
    }

    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const origin = `http://127.0.0.1:${address.port}`;
    const attemptStartedAt = Date.now();
    const persistedAttemptTimes = new Map<string, string>();
    for (const application of applications) {
      const response = await fetch(
        `${origin}/api/admin/customer-applications/${application.id}/receipt/resend`,
        { method: 'POST' },
      );
      assert.equal(response.status, application.status === 'sent' ? 200 : 502);
      const body = await response.json() as {
        customerReceiptStatus: string;
        customerReceiptAttemptedAt: string;
      };
      assert.equal(body.customerReceiptStatus, application.status);
      assert.ok(Date.parse(body.customerReceiptAttemptedAt) >= attemptStartedAt);

      const stored = await pool.query<{
        customer_receipt_delivery_status: string;
        customer_receipt_attempted_at: Date;
      }>(
        `SELECT customer_receipt_delivery_status, customer_receipt_attempted_at
         FROM customer_applications
         WHERE id = $1`,
        [application.id],
      );
      assert.equal(stored.rowCount, 1);
      assert.equal(stored.rows[0].customer_receipt_delivery_status, application.status);
      assert.equal(stored.rows[0].customer_receipt_attempted_at.toISOString(), body.customerReceiptAttemptedAt);
      persistedAttemptTimes.set(application.id, stored.rows[0].customer_receipt_attempted_at.toISOString());
    }

    const listResponse = await fetch(`${origin}/api/admin/customer-applications`);
    assert.equal(listResponse.status, 200);
    const list = await listResponse.json() as {
      applications: {
        id: string;
        customerReceiptStatus: string | null;
        customerReceiptAttemptedAt: string | null;
      }[];
    };
    for (const application of applications) {
      const listed = list.applications.find(({ id }) => id === application.id);
      assert.ok(listed);
      assert.equal(listed.customerReceiptStatus, application.status);
      assert.equal(listed.customerReceiptAttemptedAt, persistedAttemptTimes.get(application.id));

      const detailResponse = await fetch(
        `${origin}/api/admin/customer-applications/${application.id}`,
      );
      assert.equal(detailResponse.status, 200);
      const detail = await detailResponse.json() as {
        application: {
          customerReceiptStatus: string | null;
          customerReceiptAttemptedAt: string | null;
        };
      };
      assert.equal(detail.application.customerReceiptStatus, application.status);
      assert.equal(detail.application.customerReceiptAttemptedAt, listed.customerReceiptAttemptedAt);
    }
  } finally {
    if (server.listening) {
      server.close();
      await once(server, 'close');
    }
    for (const application of applications) {
      await pool.query('DELETE FROM customer_applications WHERE id = $1', [application.id]).catch(() => undefined);
      await pool.query('DELETE FROM form_submissions WHERE id = $1', [application.orderSubmissionId]).catch(() => undefined);
    }
    await pool.end();
    if (originalSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSecret;
  }
});

test('admin can create and copy a fresh activation link for a pending application', async () => {
  let eligible = true;
  const initialToken = Buffer.alloc(32, 8).toString('base64url');
  let activeTokenHash = crypto.createHash('sha256').update(initialToken).digest('hex');
  const statements: { sql: string; values?: unknown[] }[] = [];
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      statements.push({ sql, values });
      if (sql.includes('SELECT id FROM customer_applications')) {
        const isValid = values?.[0] === activeTokenHash && values?.[1] === 'IPT-2026-000456';
        return { rows: isValid ? [{ id: '456' }] : [], rowCount: isValid ? 1 : 0 };
      }
      if (sql.includes('UPDATE customer_applications ca')) {
        if (!eligible) return { rows: [], rowCount: 0 };
        activeTokenHash = String(values?.[1]);
        return { rows: [{ order_reference: 'IPT-2026-000456' }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/customer-applications', createCustomerApplicationRouter(pool));
  app.use('/api/admin/customer-applications', (request, _response, next) => {
    (request as Request & { authUser?: { role: 'admin' } }).authUser = { role: 'admin' };
    next();
  });
  app.use('/api/admin/customer-applications', createAdminCustomerApplicationsRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;

  try {
    const response = await fetch(`${origin}/api/admin/customer-applications/456/link`, { method: 'POST' });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const body = await response.json() as { reference: string; url: string; expiresAt: string };
    assert.equal(body.reference, 'IPT-2026-000456');
    assert.match(body.url, /^https:\/\/iptone\.co\.za\/customer-application#token=[A-Za-z0-9_-]{43}$/);

    const token = new URL(body.url).hash.slice(1).replace(/^token=/, '');
    const update = statements.find((statement) => statement.sql.includes('UPDATE customer_applications ca'));
    assert.ok(update);
    assert.equal(update.values?.[1], crypto.createHash('sha256').update(token).digest('hex'));
    assert.doesNotMatch(JSON.stringify(statements), new RegExp(token));
    assert.ok((update.values?.[2] as Date).getTime() > Date.now());
    assert.equal(await fetch(`${origin}/api/customer-applications/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: initialToken, reference: body.reference }),
    }).then((result) => result.json()).then((result: { valid: boolean }) => result.valid), false);
    assert.equal(await fetch(`${origin}/api/customer-applications/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, reference: body.reference }),
    }).then((result) => result.json()).then((result: { valid: boolean }) => result.valid), true);

    eligible = false;
    const denied = await fetch(`${origin}/api/admin/customer-applications/456/link`, { method: 'POST' });
    assert.equal(denied.status, 409);
    assert.doesNotMatch(await denied.text(), new RegExp(token));
    assert.equal(statements.some((statement) => statement.sql.includes('INSERT INTO customer_application_link_deliveries')), false);
  } finally {
    server.close();
    await once(server, 'close');
  }
});

test('admin application views include the latest delivery result and attempt history', async () => {
  const attemptedAt = '2026-12-08T10:30:00.000Z';
  const attempts = [{
    id: '8',
    source: 'admin',
    delivery_status: 'failed',
    attempted_at: attemptedAt,
  }];
  const receiptAttempts = [
    {
      id: '12',
      source: 'admin_resend',
      delivery_status: 'failed',
      attempted_at: '2026-12-08T10:40:00.000Z',
    },
    {
      id: '11',
      source: 'submission',
      delivery_status: 'sent',
      attempted_at: attemptedAt,
    },
  ];
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('latest_delivery.delivery_status')) {
        assert.match(sql, /jsonb_object_keys/);
        assert.doesNotMatch(sql, /jsonb_object_length/);
        return {
          rows: [{
            id: '123',
            reference: 'IPT-2026-000123',
            latestDeliveryStatus: 'failed',
            latestDeliveryAt: attemptedAt,
            customerReceiptStatus: 'sent',
            customerReceiptAttemptedAt: attemptedAt,
          }],
          rowCount: 1,
        };
      }
      if (sql.includes('delivery_attempts')) {
        return {
          rows: [{
            id: '123',
            order_reference: 'IPT-2026-000123',
            form_key: 'landline-numbers',
            created_at: attemptedAt,
            expires_at: attemptedAt,
            submitted_at: null,
            customer_receipt_status: 'sent',
            customer_receipt_attempted_at: attemptedAt,
            application_data_encrypted: null,
            documents: {},
            delivery_attempts: attempts,
            receipt_attempts: receiptAttempts,
            form_name: 'Landline order',
            submitted_email: 'customer@example.test',
            order_fields: { total_due_now: 'R0.00', monthly_recurring: '   ' },
          }],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    },
  } as unknown as Pool;
  const app = express();
  app.use('/api/admin/customer-applications', (request, _response, next) => {
    (request as Request & { authUser?: { role: 'admin' } }).authUser = { role: 'admin' };
    next();
  });
  app.use('/api/admin/customer-applications', createAdminCustomerApplicationsRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;

  try {
    const listResponse = await fetch(`${origin}/api/admin/customer-applications`);
    const list = await listResponse.json() as { applications: Record<string, unknown>[] };
    assert.equal(list.applications[0].latestDeliveryStatus, 'failed');
    assert.equal(list.applications[0].latestDeliveryAt, attemptedAt);
    assert.equal(list.applications[0].customerReceiptStatus, 'sent');
    assert.equal(list.applications[0].customerReceiptAttemptedAt, attemptedAt);

    const detailResponse = await fetch(`${origin}/api/admin/customer-applications/123`);
    const detail = await detailResponse.json() as {
      application: {
        deliveryAttempts: unknown[];
        receiptAttempts: unknown[];
        customerReceiptStatus: string | null;
        customerReceiptAttemptedAt: string | null;
        paymentTotals: { amountDueNow: string | null; monthlyRecurring: string | null };
      };
    };
    assert.equal(detail.application.customerReceiptStatus, 'sent');
    assert.equal(detail.application.customerReceiptAttemptedAt, attemptedAt);
    assert.deepEqual(detail.application.deliveryAttempts, attempts);
    assert.deepEqual(detail.application.receiptAttempts, receiptAttempts);
    assert.deepEqual(detail.application.paymentTotals, { amountDueNow: 'R0.00', monthlyRecurring: null });
  } finally {
    server.close();
    await once(server, 'close');
  }
});

test('admin application totals accept legacy and normalized order field names', async () => {
  const fieldsById: Record<string, Record<string, unknown>> = {
    '124': { total_signup_cost: 'R1,250.00', monthly_recurring: 0 },
    '125': { upfront_payment_due: 'R299.00', monthly_cost: 'R799.00' },
    '126': { 'TOTAL DUE NOW': 'R450.00', 'Monthly-Recurring': 'R99.00' },
  };
  const pool = {
    query: async (_sql: string, values?: unknown[]) => {
      const id = String(values?.[0] ?? '');
      const orderFields = fieldsById[id];
      return {
        rows: orderFields ? [{
          id,
          order_reference: `IPT-2026-000${id}`,
          form_key: 'test-order',
          created_at: '2026-12-08T10:30:00.000Z',
          expires_at: '2026-12-11T10:30:00.000Z',
          submitted_at: null,
          customer_receipt_status: null,
          customer_receipt_attempted_at: null,
          application_data_encrypted: null,
          documents: {},
          delivery_attempts: [],
          form_name: 'Test order',
          submitted_email: 'customer@example.test',
          order_fields: orderFields,
        }] : [],
        rowCount: orderFields ? 1 : 0,
      };
    },
  } as unknown as Pool;
  const app = express();
  app.use('/api/admin/customer-applications', (request, _response, next) => {
    (request as Request & { authUser?: { role: 'admin' } }).authUser = { role: 'admin' };
    next();
  });
  app.use('/api/admin/customer-applications', createAdminCustomerApplicationsRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;

  try {
    const expectedTotals = new Map([
      ['124', { amountDueNow: 'R1,250.00', monthlyRecurring: '0' }],
      ['125', { amountDueNow: 'R299.00', monthlyRecurring: 'R799.00' }],
      ['126', { amountDueNow: 'R450.00', monthlyRecurring: 'R99.00' }],
    ]);
    for (const [id, paymentTotals] of expectedTotals) {
      const response = await fetch(`${origin}/api/admin/customer-applications/${id}`);
      assert.equal(response.status, 200);
      const detail = await response.json() as {
        application: { paymentTotals: { amountDueNow: string | null; monthlyRecurring: string | null } };
      };
      assert.deepEqual(detail.application.paymentTotals, paymentTotals);
    }
  } finally {
    server.close();
    await once(server, 'close');
  }
});

test('admin can list and open saved applications when delivery history has not been deployed', async () => {
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('customer_application_link_deliveries')) {
        const error = new Error('relation "customer_application_link_deliveries" does not exist') as Error & { code: string };
        error.code = '42P01';
        throw error;
      }
      if (sql.includes('customer_application_receipt_deliveries')) {
        const error = new Error('relation "customer_application_receipt_deliveries" does not exist') as Error & { code: string };
        error.code = '42P01';
        throw error;
      }
      if (sql.includes('COUNT(*)')) {
        return {
          rows: [{
            id: '456',
            reference: 'IPT-2026-000456',
            formKey: 'landline-numbers',
            documentCount: 2,
            latestDeliveryStatus: null,
            latestDeliveryAt: null,
          }],
          rowCount: 1,
        };
      }
      if (sql.includes('WHERE ca.id = $1')) {
        return {
          rows: [{
            id: '456',
            order_reference: 'IPT-2026-000456',
            form_key: 'landline-numbers',
            created_at: '2026-12-08T10:30:00.000Z',
            expires_at: '2026-12-11T10:30:00.000Z',
            submitted_at: '2026-12-08T11:00:00.000Z',
            customer_receipt_status: null,
            customer_receipt_attempted_at: null,
            application_data_encrypted: null,
            documents: {},
            delivery_attempts: [],
            receipt_attempts: [],
            form_name: 'Landline order',
            submitted_email: 'customer@example.test',
          }],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    },
  } as unknown as Pool;
  const app = express();
  app.use('/api/admin/customer-applications', (request, _response, next) => {
    (request as Request & { authUser?: { role: 'admin' } }).authUser = { role: 'admin' };
    next();
  });
  app.use('/api/admin/customer-applications', createAdminCustomerApplicationsRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;

  try {
    const listResponse = await fetch(`${origin}/api/admin/customer-applications`);
    assert.equal(listResponse.status, 200);
    const list = await listResponse.json() as { applications: Record<string, unknown>[] };
    assert.equal(list.applications[0].reference, 'IPT-2026-000456');
    assert.equal(list.applications[0].latestDeliveryStatus, null);

    const detailResponse = await fetch(`${origin}/api/admin/customer-applications/456`);
    assert.equal(detailResponse.status, 200);
    const detail = await detailResponse.json() as {
      application: {
        reference: string;
        customerReceiptStatus: string | null;
        customerReceiptAttemptedAt: string | null;
        deliveryAttempts: unknown[];
        receiptAttempts: unknown[];
        paymentTotals: { amountDueNow: string | null; monthlyRecurring: string | null };
      };
    };
    assert.equal(detail.application.reference, 'IPT-2026-000456');
    assert.equal(detail.application.customerReceiptStatus, null);
    assert.equal(detail.application.customerReceiptAttemptedAt, null);
    assert.deepEqual(detail.application.deliveryAttempts, []);
    assert.deepEqual(detail.application.receiptAttempts, []);
    assert.deepEqual(detail.application.paymentTotals, { amountDueNow: null, monthlyRecurring: null });
  } finally {
    server.close();
    await once(server, 'close');
  }
});

test('customers can request replacements without learning whether their details match', async () => {
  const statements: { sql: string; values?: unknown[] }[] = [];
  let eligible = true;
  let failDelivery = false;
  let failDatabaseOperation = false;
  let activeTokenHash = crypto.createHash('sha256').update('initial active token').digest('hex');
  let lockOwner: object | null = null;
  let customerQueueLockOwner: object | null = null;
  let sentEmailCount = 0;
  let sentEmail: { email: string; reference: string; path: string; expiresAt: string } | undefined;
  const savedEmail = 'customer@example.test';
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      statements.push({ sql, values });
      if (failDatabaseOperation && sql.includes('UPDATE customer_applications ca')) {
        throw new Error('Test-only database failure.');
      }
      if (sql.includes('SELECT ca.id::text AS id')) {
        const matchesSavedOrder = eligible
          && values?.[0] === 'IPT-2026-000123'
          && values?.[1] === savedEmail;
        return matchesSavedOrder ? { rows: [{ id: '123' }], rowCount: 1 } : { rows: [], rowCount: 0 };
      }
      if (sql.includes('INSERT INTO customer_application_link_deliveries')) {
        return { rows: [{ id: String(statements.length) }], rowCount: 1 };
      }
      if (!sql.includes('UPDATE customer_applications ca')) return { rows: [], rowCount: 0 };
      const matchesSavedOrder = eligible
        && values?.[0] === 'IPT-2026-000123'
        && values?.[1] === savedEmail;
      if (matchesSavedOrder) activeTokenHash = String(values?.[2]);
      return matchesSavedOrder ? {
        rows: [{ id: '123', order_reference: 'IPT-2026-000123', submitted_email: 'customer@example.test' }],
        rowCount: 1,
      } : { rows: [], rowCount: 0 };
    },
    connect: async () => {
      const owner = {};
      return {
        query: async (sql: string, values?: unknown[]) => {
          if (sql.includes('pg_advisory_lock(')) {
            if (sql.includes('customer-queue')) customerQueueLockOwner = owner;
            else lockOwner = owner;
            return { rows: [], rowCount: 1 };
          }
          if (sql.includes('pg_try_advisory_lock')) {
            if (lockOwner) return { rows: [{ acquired: false }], rowCount: 1 };
            lockOwner = owner;
            return { rows: [{ acquired: true }], rowCount: 1 };
          }
          if (sql.includes('pg_advisory_unlock')) {
            if (sql.includes('customer-queue')) {
              if (customerQueueLockOwner === owner) customerQueueLockOwner = null;
            } else if (lockOwner === owner) lockOwner = null;
            return { rows: [{ released: true }], rowCount: 1 };
          }
          return pool.query(sql, values);
        },
        release: () => undefined,
      };
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/customer-applications', createCustomerApplicationRouter(
    pool,
    async (email, invite) => {
      sentEmailCount += 1;
      sentEmail = { email, ...invite };
      if (failDelivery) throw new Error('Test-only email delivery failure.');
    },
  ));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;
  const request = (email = ' Customer@Example.Test ', reference = 'ipt-2026-000123') =>
    fetch(`${origin}/api/customer-applications/replacement`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reference,
        email,
      }),
    });

  try {
    const matched = await request();
    assert.equal(matched.status, 202);
    const matchedBody = await matched.json();
    assert.deepEqual(matchedBody, {
      message: 'If the details match a pending application, we’ll email a replacement link. If it does not arrive, contact IPT One.',
    });
    assert.equal(sentEmail?.email, 'customer@example.test');
    assert.equal(sentEmail?.reference, 'IPT-2026-000123');
    assert.match(sentEmail?.path || '', /^\/customer-application#token=[A-Za-z0-9_-]{43}$/);

    const update = statements.find((statement) => statement.sql.includes('UPDATE customer_applications ca'))!;
    assert.match(update.sql, /LOWER\(TRIM\(fs\.submitted_email\)\) = \$2/);
    assert.match(update.sql, /ca\.expires_at > NOW\(\) AND ca\.submitted_at IS NULL/);
    assert.deepEqual(update.values?.slice(0, 2), ['IPT-2026-000123', 'customer@example.test']);
    const token = new URL(sentEmail!.path, 'https://iptone.co.za').hash.slice(1).replace(/^token=/, '');
    assert.equal(update.values?.[2], crypto.createHash('sha256').update(token).digest('hex'));
    assert.ok((update.values?.[3] as Date).getTime() > Date.now());
    assert.equal(activeTokenHash, update.values?.[2]);
    assert.equal(lockOwner, null);
    assert.deepEqual(
      statements.find((statement) => statement.sql.includes('INSERT INTO customer_application_link_deliveries'))?.values,
      ['123', 'customer'],
    );
    assert.ok(statements.some((statement) =>
      statement.sql.includes('SET delivery_status = \'sent\''),
    ));

    const tokenHashBeforeMismatch = activeTokenHash;
    const sentEmailsBeforeMismatch = sentEmailCount;
    const mismatchedEmail = await request('attacker@example.test');
    assert.equal(mismatchedEmail.status, matched.status);
    assert.deepEqual(await mismatchedEmail.json(), matchedBody);
    assert.equal(sentEmailCount, sentEmailsBeforeMismatch);
    assert.equal(activeTokenHash, tokenHashBeforeMismatch);

    const sentEmailsBeforeDatabaseFailure = sentEmailCount;
    const deliveryAttemptsBeforeDatabaseFailure = statements.filter((statement) =>
      statement.sql.includes('INSERT INTO customer_application_link_deliveries'),
    ).length;
    failDatabaseOperation = true;
    const databaseFailure = await request();
    failDatabaseOperation = false;
    assert.equal(databaseFailure.status, matched.status);
    assert.deepEqual(await databaseFailure.json(), matchedBody);
    assert.equal(sentEmailCount, sentEmailsBeforeDatabaseFailure);
    assert.equal(
      statements.filter((statement) => statement.sql.includes('INSERT INTO customer_application_link_deliveries')).length,
      deliveryAttemptsBeforeDatabaseFailure,
    );

    failDelivery = true;
    const deliveryFailure = await request();
    assert.equal(deliveryFailure.status, matched.status);
    assert.deepEqual(await deliveryFailure.json(), matchedBody);

    failDelivery = false;
    eligible = false;
    assert.equal((await request()).status, 202);
    assert.equal((await request()).status, 429);
    assert.equal(statements.filter((statement) => statement.sql.includes('INSERT INTO customer_application_link_deliveries')).length, 2);
  } finally {
    server.close();
    await once(server, 'close');
  }
});

test('expired and submitted applications cannot receive replacement links', {
  skip: !process.env.DATABASE_URL,
}, async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const suffix = crypto.randomUUID();
  const applications: {
    id: string;
    orderSubmissionId: string;
    reference: string;
    email: string;
    state: 'expired' | 'submitted';
    tokenHash: string;
  }[] = [];
  let sentEmailCount = 0;
  const app = express();
  app.use(express.json());
  app.use('/api/customer-applications', createCustomerApplicationRouter(pool, async () => {
    sentEmailCount += 1;
  }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;
  const acknowledgement = {
    message: 'If the details match a pending application, we’ll email a replacement link. If it does not arrive, contact IPT One.',
  };

  try {
    for (const state of ['expired', 'submitted'] as const) {
      const orderReference = `IPT-2026-${state === 'expired' ? '800001' : '800002'}`;
      const email = `${state}-${suffix}@example.test`;
      const tokenHash = crypto.createHash('sha256').update(`${state} original token ${suffix}`).digest('hex');
      const order = await pool.query<{ id: string }>(
        `INSERT INTO form_submissions
           (capture_token, form_name, source_path, submitted_email, fields, channel, delivery_status)
         VALUES ($1, 'Customer application replacement test', '/test/customer-application', $2, '{}'::jsonb, 'order_email', 'sent')
         RETURNING id::text AS id`,
        [crypto.randomUUID(), email],
      );
      const orderSubmissionId = order.rows[0].id;
      const application = await pool.query<{ id: string }>(
        `INSERT INTO customer_applications
           (order_submission_id, order_reference, form_key, token_hash, expires_at, submitted_at)
         VALUES ($1, $2, 'test-customer-application', $3,
                 CASE WHEN $4 = 'expired' THEN NOW() - INTERVAL '1 day' ELSE NOW() + INTERVAL '1 day' END,
                 CASE WHEN $4 = 'submitted' THEN NOW() ELSE NULL END)
         RETURNING id::text AS id`,
        [orderSubmissionId, orderReference, tokenHash, state],
      );
      applications.push({
        id: application.rows[0].id,
        orderSubmissionId,
        reference: orderReference,
        email,
        state,
        tokenHash,
      });
    }

    const baseline = await fetch(`${origin}/api/customer-applications/replacement`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference: 'not-a-reference', email: 'not-an-email' }),
    });
    assert.equal(baseline.status, 202);
    assert.deepEqual(await baseline.json(), acknowledgement);

    for (const application of applications) {
      const response = await fetch(`${origin}/api/customer-applications/replacement`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reference: application.reference,
          email: application.email,
        }),
      });
      assert.equal(response.status, baseline.status);
      assert.deepEqual(await response.json(), acknowledgement);

      const stored = await pool.query<{ token_hash: string; expires_at: Date; submitted_at: Date | null }>(
        'SELECT token_hash, expires_at, submitted_at FROM customer_applications WHERE id = $1',
        [application.id],
      );
      assert.equal(stored.rowCount, 1);
      assert.equal(stored.rows[0].token_hash, application.tokenHash);
      if (application.state === 'expired') {
        assert.ok(stored.rows[0].expires_at.getTime() < Date.now());
        assert.equal(stored.rows[0].submitted_at, null);
      } else {
        assert.ok(stored.rows[0].expires_at.getTime() > Date.now());
        assert.ok(stored.rows[0].submitted_at);
      }
    }
    assert.equal(sentEmailCount, 0);
  } finally {
    server.close();
    await once(server, 'close');
    for (const application of applications) {
      await pool.query('DELETE FROM customer_applications WHERE id = $1', [application.id]).catch(() => undefined);
      await pool.query('DELETE FROM form_submissions WHERE id = $1', [application.orderSubmissionId]).catch(() => undefined);
    }
    await pool.end();
  }
});

test('replacement application email keeps the order reference and one-time link together', async () => {
  const previousUrl = process.env.SMTP_URL;
  const previousFrom = process.env.SMTP_FROM;
  process.env.SMTP_URL = 'smtp://mailer@example.test:password@mail.example.test:587';
  process.env.SMTP_FROM = 'mailer@example.test';
  let message: { to: string; subject: string; html: string } | undefined;
  let closed = false;
  const pool = {
    query: async () => ({ rows: [], rowCount: 0 }),
  } as unknown as Pool;
  try {
    await sendCustomerApplicationInviteEmail(
      pool,
      'customer@example.test',
      {
        reference: 'IPT-2026-000123',
        path: '/customer-application#token=abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG',
        expiresAt: addApplicationBusinessDays(new Date(), CUSTOMER_APPLICATION_INVITE_BUSINESS_DAYS).toISOString(),
        emailType: 'replacement',
      },
      (() => ({
        sendMail: async (mail: { to: string; subject: string; html: string }) => { message = mail; },
        close: () => { closed = true; },
      })) as never,
    );
    assert.equal(message?.to, 'customer@example.test');
    assert.match(message?.subject || '', /IPT-2026-000123/);
    assert.match(message?.html || '', /IPT-2026-000123/);
    assert.match(message?.html || '', /https:\/\/iptone\.co\.za\/customer-application#token=/);
    assert.match(message?.html || '', /expires after 3 business days/);
    assert.match(message?.html || '', /reopen it before submitting/);
    assert.match(message?.html || '', /application is locked/);
    assert.equal(closed, true);
  } finally {
    if (previousUrl === undefined) delete process.env.SMTP_URL;
    else process.env.SMTP_URL = previousUrl;
    if (previousFrom === undefined) delete process.env.SMTP_FROM;
    else process.env.SMTP_FROM = previousFrom;
  }
});

test('application reminder email has reminder copy and a fresh private link', async () => {
  const previousUrl = process.env.SMTP_URL;
  const previousFrom = process.env.SMTP_FROM;
  process.env.SMTP_URL = 'smtp://mailer@example.test:password@mail.example.test:587';
  process.env.SMTP_FROM = 'mailer@example.test';
  let message: { to: string; subject: string; html: string } | undefined;
  const pool = {
    query: async () => ({ rows: [], rowCount: 0 }),
  } as unknown as Pool;
  try {
    await sendCustomerApplicationInviteEmail(
      pool,
      'customer@example.test',
      {
        reference: 'IPT-2026-000789',
        path: '/customer-application#token=abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG',
        expiresAt: addApplicationBusinessDays(new Date(), CUSTOMER_APPLICATION_INVITE_BUSINESS_DAYS).toISOString(),
        emailType: 'reminder',
      },
      (() => ({
        sendMail: async (mail: { to: string; subject: string; html: string }) => { message = mail; },
        close: () => undefined,
      })) as never,
    );
    assert.equal(message?.to, 'customer@example.test');
    assert.match(message?.subject || '', /^Reminder: complete your service application/);
    assert.match(message?.html || '', /This is a reminder to complete your service application/);
    assert.match(message?.html || '', /IPT-2026-000789/);
    assert.match(message?.html || '', /Complete your application/);
    assert.match(message?.html || '', /expires after 3 business days/);
    assert.match(message?.html || '', /https:\/\/iptone\.co\.za\/customer-application#token=/);
  } finally {
    if (previousUrl === undefined) delete process.env.SMTP_URL;
    else process.env.SMTP_URL = previousUrl;
    if (previousFrom === undefined) delete process.env.SMTP_FROM;
    else process.env.SMTP_FROM = previousFrom;
  }
});

test('completed application emails include the order summary and bank payment details for the customer', async () => {
  const previousUrl = process.env.SMTP_URL;
  const previousFrom = process.env.SMTP_FROM;
  process.env.SMTP_URL = 'smtp://mailer@example.test:password@mail.example.test:587';
  process.env.SMTP_FROM = 'mailer@example.test';
  const messages: {
    to: string;
    subject: string;
    text: string;
    html: string;
    attachments?: { filename: string; content: Buffer; contentType: string }[];
  }[] = [];
  let closed = false;
  const pool = {
    query: async () => ({ rows: [], rowCount: 0 }),
  } as unknown as Pool;
  const proof = Buffer.from('%PDF-1.4\nAddress document');
  const identity = Buffer.from('%PDF-1.4\nIdentity document');
  const orderFields = {
    plan_selection: 'Hosted PBX Business',
    number_setup: 'Port existing numbers',
    number_setup_type: 'port',
    ported_numbers: '0211234567',
    porting_fee: 'R200.00',
    total_due_now: 'R1,250.00',
    monthly_recurring: 'R799.00',
    once_off_fee: 'R200.00',
  };
  (pool as unknown as { query: (sql: string) => Promise<unknown> }).query = async (sql: string) => ({
    rows: sql.includes('FROM customer_applications ca')
      ? [{ form_name: 'Hosted PBX order', fields: orderFields }]
      : [],
    rowCount: sql.includes('FROM customer_applications ca') ? 1 : 0,
  });

  try {
    const sent = await sendCustomerApplicationSubmissionEmail(
      pool,
      {
        reference: 'IPT-2026-000123',
        details: {
          applicantType: 'individual',
          fullName: '<Morgan Example>',
          email: 'morgan@example.test',
          phone: '0836000152',
          whatsappNumber: '0836000152',
          addressLine1: '10 Example Road',
          addressLine2: 'Unit 2',
          suburb: 'Hatfield',
          city: 'Pretoria',
          province: 'Gauteng',
          postalCode: '0083',
          country: 'South Africa',
          idDocumentType: 'id',
          idNumber: '9001015009087',
          companyName: '',
          companyRegistrationNumber: '',
          termsAccepted: true,
          termsAcceptedAt: '2026-12-15T12:00:00.000Z',
          termsUrl: 'https://iptone.co.za/terms-and-conditions',
        },
        attachments: [
          { filename: 'proof-of-address.pdf', contentType: 'application/pdf', content: proof },
          { filename: 'id-document.pdf', contentType: 'application/pdf', content: identity },
        ],
      },
      (() => ({
        sendMail: async (message: typeof messages[number]) => { messages.push(message); },
        close: () => { closed = true; },
      })) as never,
    );

    assert.deepEqual(sent, { adminNotificationsSent: true, customerConfirmationSent: true });
    assert.deepEqual(messages.map(({ to }) => to), [
      'admin@iptone.co.za',
      'info@iptone.co.za',
      'morgan@example.test',
    ]);
    assert.ok(messages.every(({ subject }) => subject.includes('IPT-2026-000123')));
    assert.ok(messages.slice(0, 2).every(({ html, text }) => html.includes('9001015009087') && text.includes('10 Example Road, Unit 2, Hatfield, Pretoria, Gauteng, 0083, South Africa')));
    assert.ok(messages.slice(0, 2).every(({ html, text }) => html.includes('Terms and Conditions accepted') && text.includes('Terms acceptance time: 2026-12-15T12:00:00.000Z')));
    assert.ok(messages.slice(0, 2).every(({ html, text }) => html.includes('https://iptone.co.za/terms-and-conditions') && text.includes('https://iptone.co.za/terms-and-conditions')));
    assert.ok(messages.slice(0, 2).every(({ html }) => html.includes('&lt;Morgan Example&gt;') && !html.includes('<Morgan Example>')));
    assert.ok(messages.slice(0, 2).every(({ attachments }) => attachments?.length === 2));
    assert.deepEqual(messages[0].attachments?.map(({ filename }) => filename), ['proof-of-address.pdf', 'id-document.pdf']);
    assert.deepEqual(messages[0].attachments?.map(({ content }) => content), [proof, identity]);
    assert.match(messages[2].text, /IPT-2026-000123/);
    assert.match(messages[2].html, /IPT-2026-000123/);
    assert.match(messages[2].html, /Thank you for your order/);
    assert.match(messages[2].html, /Hosted PBX Business/);
    assert.match(messages[2].html, /Monthly Recurring Amount/);
    assert.match(messages[2].html, /R799\.00/);
    assert.match(messages[2].html, /Setup\/Activation may take up to 24 hours during weekdays Monday to Friday/);
    assert.match(messages[2].html, /Account Number: 1052989314/);
    assert.match(messages[2].html, /Account Number: 63138352024/);
    assert.match(messages[2].html, /Account number: 2123255890/);
    assert.match(messages[2].html, /Ref: IPT-2026-000123/g);
    assert.match(messages[2].html, /Amount: R1,250\.00/g);
    assert.match(messages[2].text, /Send proof of payment to admin@iptone\.co\.za or on WhatsApp 0735491101/);
    assert.equal((messages[2].html.match(/Send proof of payment to/g) || []).length, 1);
    assert.ok(messages[2].html.indexOf('Send proof of payment to') > messages[2].html.lastIndexOf('Nedbank'));
    assert.ok(messages[2].html.indexOf('If you have questions, reply to this email') > messages[2].html.indexOf('Send proof of payment to'));
    assert.match(messages[2].html, /href="https:\/\/wa\.me\/27836000152"/);
    assert.equal(messages[2].attachments, undefined);
    assert.doesNotMatch(messages[2].text, /9001015009087|Example Road/);
    assert.equal(closed, true);
  } finally {
    if (previousUrl === undefined) delete process.env.SMTP_URL;
    else process.env.SMTP_URL = previousUrl;
    if (previousFrom === undefined) delete process.env.SMTP_FROM;
    else process.env.SMTP_FROM = previousFrom;
  }
});

test('receipt resend sends only the completed-application email to the customer', async () => {
  const previousUrl = process.env.SMTP_URL;
  const previousFrom = process.env.SMTP_FROM;
  process.env.SMTP_URL = 'smtp://mailer@example.test:password@mail.example.test:587';
  process.env.SMTP_FROM = 'mailer@example.test';
  const recipients: string[] = [];
  let closed = false;
  const pool = {
    query: async () => ({ rows: [], rowCount: 0 }),
  } as unknown as Pool;

  try {
    const sent = await sendCustomerApplicationReceiptEmail(
      pool,
      {
        reference: 'IPT-2026-000123',
        details: {
          applicantType: 'individual',
          fullName: 'Receipt Customer',
          email: 'receipt@example.test',
          phone: '0836000152',
          whatsappNumber: '0836000152',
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
          termsAccepted: true,
          termsAcceptedAt: '2026-12-15T12:00:00.000Z',
          termsUrl: 'https://iptone.co.za/terms-and-conditions',
        },
        attachments: [],
      },
      (() => ({
        sendMail: async (message: { to: string }) => { recipients.push(message.to); },
        close: () => { closed = true; },
      })) as never,
    );

    assert.equal(sent, true);
    assert.deepEqual(recipients, ['receipt@example.test']);
    assert.equal(closed, true);
  } finally {
    if (previousUrl === undefined) delete process.env.SMTP_URL;
    else process.env.SMTP_URL = previousUrl;
    if (previousFrom === undefined) delete process.env.SMTP_FROM;
    else process.env.SMTP_FROM = previousFrom;
  }
});

test('completed application receipts use the order totals for each supported service family', async () => {
  const previousUrl = process.env.SMTP_URL;
  const previousFrom = process.env.SMTP_FROM;
  process.env.SMTP_URL = 'smtp://mailer@example.test:password@mail.example.test:587';
  process.env.SMTP_FROM = 'mailer@example.test';

  const cases = [
    {
      name: 'one-off order',
      fields: { plan_selection: 'One-off activation', upfront_payment_due: 'R325.00' },
      dueNow: 'R325.00',
      monthly: 'To be confirmed',
    },
    {
      name: 'recurring order',
      fields: { plan_selection: 'Recurring service', total_due_now: 'R499.00', monthly_cost: 'R249.00' },
      dueNow: 'R499.00',
      monthly: 'R249.00',
    },
    {
      name: 'number porting order',
      fields: { number_setup_type: 'port', porting_fee: 'R450.00', total_due_now: 'R1,146.00', monthly_recurring: 'R99.00' },
      dueNow: 'R1,146.00',
      monthly: 'R99.00',
    },
    {
      name: 'data SIM order',
      fields: { plan_selection: 'Telkom Data 100 GB', total_signup_cost: 'R1,828.00', monthly_recurring: 'R1,729.00' },
      dueNow: 'R1,828.00',
      monthly: 'R1,729.00',
    },
    {
      name: 'fiber order',
      fields: { plan_selection: 'Home Fibre 100 Mbps', upfront_payment_due: 'R299.00', monthly_cost: 'R799.00' },
      dueNow: 'R299.00',
      monthly: 'R799.00',
    },
    {
      name: 'hosted PBX order',
      fields: { plan_selection: 'Hosted PBX Business', total_due_now: 'R1,250.00', monthly_recurring: 'R799.00' },
      dueNow: 'R1,250.00',
      monthly: 'R799.00',
    },
    {
      name: 'order with incomplete totals',
      fields: { once_off_fee: 'R200.00', monthly_cost: 'R799.00' },
      dueNow: 'To be confirmed',
      monthly: 'R799.00',
    },
    {
      name: 'order with no totals',
      fields: { plan_selection: 'Unpriced order' },
      dueNow: 'To be confirmed',
      monthly: 'To be confirmed',
    },
  ] as const;

  try {
    for (const [index, orderCase] of cases.entries()) {
      const reference = `IPT-2026-${String(300 + index).padStart(6, '0')}`;
      const messages: { to: string; subject: string; text: string; html: string }[] = [];
      const pool = {
        query: async (sql: string) => {
          if (sql.includes('FROM affiliate_smtp_settings')) return { rows: [], rowCount: 0 };
          if (sql.includes('FROM customer_applications ca')) {
            return {
              rows: [{ form_name: orderCase.name, fields: orderCase.fields }],
              rowCount: 1,
            };
          }
          return { rows: [], rowCount: 0 };
        },
      } as unknown as Pool;

      const result = await sendCustomerApplicationSubmissionEmail(
        pool,
        {
          reference,
          details: {
            applicantType: 'individual',
            fullName: 'Receipt Test',
            email: 'receipt@example.test',
            phone: '0836000152',
            whatsappNumber: '0836000152',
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
            termsAccepted: true,
            termsAcceptedAt: '2026-12-15T12:00:00.000Z',
            termsUrl: 'https://iptone.co.za/terms-and-conditions',
          },
          attachments: [],
        },
        (() => ({
          sendMail: async (message: typeof messages[number]) => { messages.push(message); },
          close: () => undefined,
        })) as never,
      );

      assert.deepEqual(result, { adminNotificationsSent: true, customerConfirmationSent: true }, orderCase.name);
      assert.equal(messages.length, 3, orderCase.name);
      const receipt = messages[2];
      assert.equal(receipt.to, 'receipt@example.test', orderCase.name);
      assert.ok(receipt.subject.includes(reference), orderCase.name);
      assert.match(receipt.html, new RegExp(`Order Reference: <strong>${reference}</strong>`), orderCase.name);
      assert.match(receipt.html, new RegExp(`Amount due now: ${orderCase.dueNow}`), orderCase.name);
      assert.match(receipt.html, new RegExp(`Monthly Recurring Amount: ${orderCase.monthly}`), orderCase.name);
      assert.equal((receipt.html.match(new RegExp(`Ref: ${reference}`, 'g')) || []).length, 3, orderCase.name);
      assert.equal((receipt.html.match(new RegExp(`<br>Amount: ${orderCase.dueNow.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g')) || []).length, 3, orderCase.name);
      if (orderCase.dueNow === 'To be confirmed') {
        assert.doesNotMatch(receipt.html, /Amount due now: R\d/);
      }
    }
  } finally {
    if (previousUrl === undefined) delete process.env.SMTP_URL;
    else process.env.SMTP_URL = previousUrl;
    if (previousFrom === undefined) delete process.env.SMTP_FROM;
    else process.env.SMTP_FROM = previousFrom;
  }
});
