import assert from 'node:assert/strict';
import { createServer, request as sendHttpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import express, { type Express } from 'express';
import { test } from 'node:test';
import type { Pool } from 'pg';
import { FORMSPREE_FORWARD_URL, PBX_SIGNUP_CONFIRMATION_URL } from '../config';
import type { AuthRequest } from '../server/auth';
import {
  createAdminFormSubmissionRouter,
  createFormSubmissionRouter,
  FORM_SUBMISSION_RETENTION_DAYS,
  purgeExpiredEnquirySubmissions,
} from '../server/formSubmissions';

const withServer = async (app: Express, run: (baseUrl: string) => Promise<void>) => {
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
};

const postJson = (url: string, body: Record<string, unknown>) =>
  new Promise<{ status: number; body: Record<string, unknown> }>((resolve, reject) => {
    const request = sendHttpRequest(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    }, (response) => {
      let responseBody = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => { responseBody += chunk; });
      response.on('end', () => {
        resolve({
          status: response.statusCode || 0,
          body: responseBody ? JSON.parse(responseBody) as Record<string, unknown> : {},
        });
      });
    });
    request.on('error', reject);
    request.end(JSON.stringify(body));
  });

const postUrlEncoded = (url: string, body: Record<string, string>, referer: string) =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    const encodedBody = new URLSearchParams(body).toString();
    const request = sendHttpRequest(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(encodedBody),
        Referer: referer,
      },
    }, (response) => {
      let responseBody = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => { responseBody += chunk; });
      response.on('end', () => resolve({ status: response.statusCode || 0, body: responseBody }));
    });
    request.on('error', reject);
    request.end(encodedBody);
  });

test('failed native PBX sign-ups get a branded retry page for all five products', async () => {
  const products = [
    { path: '/services/hosted-pbx/vodia', modal: 'vodia-signup-modal' },
    { path: '/services/hosted-pbx/ucx', modal: 'ucx-signup-modal' },
    { path: '/services/hosted-pbx/yeastar', modal: 'yeastar-signup-modal' },
    { path: '/services/hosted-pbx/bicom-pbx', modal: 'bicom-pbx-signup-modal' },
    { path: '/services/hosted-pbx/ipt-hosted-extensions', modal: 'ipt-hosted-extensions-signup-modal' },
  ];
  let nextId = 0;
  const deliveryUpdates: { status: string; failures: string[] }[] = [];
  const pool = {
    query: async (sql: string, values: unknown[] = []) => {
      if (sql.includes('INSERT INTO form_submissions')) return { rows: [{ id: ++nextId }], rowCount: 1 };
      if (sql.includes('UPDATE form_submissions SET delivery_status')) {
        deliveryUpdates.push({ status: String(values[0]), failures: values[1] as string[] });
        return { rows: [], rowCount: 1 };
      }
      throw new Error(`Unexpected SQL in test: ${sql}`);
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.urlencoded({ extended: true }));
  app.use('/api/form-submissions', createFormSubmissionRouter(pool, async () => ({
    configured: true,
    sent: false,
    recipientCount: 1,
  })));

  await withServer(app, async (baseUrl) => {
    for (const product of products) {
      const result = await postUrlEncoded(`${baseUrl}/api/form-submissions/forward`, {
        name: 'PBX failure test',
        email: 'pbx-failure@example.invalid',
        _subject: 'PBX failure test',
        _next: PBX_SIGNUP_CONFIRMATION_URL,
      }, `${baseUrl}${product.path}`);

      assert.equal(result.status, 502);
      assert.match(result.body, /IPT One/);
      assert.match(result.body, /We couldn’t send your request\./);
      assert.match(result.body, /Your request was not sent, so our team has not received it\./);
      assert.match(result.body, new RegExp(`href="${product.path}#${product.modal}"`));
      assert.doesNotMatch(result.body, /Thank you — we received your request/);
    }
  });
  assert.deepEqual(deliveryUpdates, products.map(() => ({
    status: 'delivery_failed',
    failures: ['sales_notification'],
  })));
});

test('expired Formspree enquiry copies are deleted at the chosen 90-day limit', async () => {
  let query = '';
  let values: unknown[] = [];
  const pool = {
    query: async (statement: string, params: unknown[] = []) => {
      query = statement;
      values = params;
      return { rows: [], rowCount: 4 };
    },
  } as unknown as Pool;

  const deleted = await purgeExpiredEnquirySubmissions(pool);

  assert.equal(FORM_SUBMISSION_RETENTION_DAYS, 90);
  assert.equal(deleted, 4);
  assert.match(query, /DELETE FROM form_submissions/);
  assert.match(query, /channel = 'formspree'/);
  assert.match(query, /created_at <= NOW\(\)/);
  assert.deepEqual(values, [90]);
});

test('Formspree enquiry is saved as pending before forwarding and delivery status is retained', async () => {
  for (const delivery of [{ status: 200, expected: 'sent', apiStatus: 200 }, { status: 503, expected: 'delivery_failed', apiStatus: 502 }]) {
    const statements: { sql: string; values: unknown[] }[] = [];
    const pool = {
      query: async (sql: string, values: unknown[] = []) => {
        statements.push({ sql, values });
        if (sql.includes('INSERT INTO form_submissions')) return { rows: [{ id: 17 }], rowCount: 1 };
        if (sql.includes('UPDATE form_submissions SET delivery_status')) return { rows: [], rowCount: 1 };
        throw new Error(`Unexpected SQL in test: ${sql}`);
      },
    } as unknown as Pool;
    const app = express();
    app.use(express.json());
    app.use('/api/form-submissions', createFormSubmissionRouter(pool, async () => ({
      configured: false,
      sent: false,
      recipientCount: 0,
    })));

    const previousFetch = globalThis.fetch;
    const forwarded: { url: string; payload: string }[] = [];
    globalThis.fetch = async (input, init) => {
      forwarded.push({ url: String(input), payload: String(init?.body || '') });
      return new Response(JSON.stringify(delivery.status === 200 ? { ok: true } : { errors: ['delivery failed'] }), {
        status: delivery.status,
        headers: { 'Content-Type': 'application/json' },
      });
    };
    try {
      await withServer(app, async (baseUrl) => {
        const result = await postJson(`${baseUrl}/api/form-submissions/forward`, {
          name: 'Example Enquiry',
          email: 'example@example.invalid',
          message: 'A sample service enquiry for delivery recovery.',
          _subject: 'New Service Inquiry',
        });
        assert.equal(result.status, delivery.apiStatus);
        assert.equal(forwarded.length, 1);
        assert.equal(forwarded[0].url, FORMSPREE_FORWARD_URL);
        assert.match(forwarded[0].payload, /sample service enquiry/);
        assert.equal(statements[0].values[6], 'email_pending');
        assert.equal(statements.at(-1)?.values[0], delivery.expected);
      });
    } finally {
      globalThis.fetch = previousFetch;
    }
  }
});

test('wholesale requests retain the Formspree sales fallback but fail without a customer copy', async () => {
  const updates: { status: string; failures: string[] }[] = [];
  const pool = {
    query: async (sql: string, values: unknown[] = []) => {
      if (sql.includes('INSERT INTO form_submissions')) return { rows: [{ id: 23 }], rowCount: 1 };
      if (sql.includes('UPDATE form_submissions SET delivery_status')) {
        updates.push({ status: String(values[0]), failures: values[1] as string[] });
        return { rows: [], rowCount: 1 };
      }
      throw new Error(`Unexpected SQL in test: ${sql}`);
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/form-submissions', createFormSubmissionRouter(
    pool,
    async () => ({ configured: false, sent: false, recipientCount: 0 }),
    async () => ({ configured: false, sent: false }),
  ));

  const previousFetch = globalThis.fetch;
  const forwarded: string[] = [];
  globalThis.fetch = async (input) => {
    forwarded.push(String(input));
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    await withServer(app, async (baseUrl) => {
      const result = await postJson(`${baseUrl}/api/form-submissions/forward`, {
        companyName: 'Example Telecoms',
        contactName: 'Sample Applicant',
        email: 'applicant@example.invalid',
        phone: '0120000000',
        whatsapp_number: '0836000152',
        website: 'https://example.invalid',
        businessDescription: 'We provide internet and voice services to local businesses.',
        monthlyMinutes: '50k-250k',
        privacy: 'accepted',
        _subject: 'New Wholesale Partner Application: Example Telecoms',
      });
      assert.equal(result.status, 502);
      assert.match(String(result.body.error), /could not email your confirmation copy/i);
    });
  } finally {
    globalThis.fetch = previousFetch;
  }

  assert.deepEqual(forwarded, [FORMSPREE_FORWARD_URL]);
  assert.deepEqual(updates, [{
    status: 'delivery_failed',
    failures: ['customer_confirmation'],
  }]);
});

test('only an authorized admin can delete submission records from any channel', async () => {
  const previousAdminEmail = process.env.ADMIN_EMAIL;
  process.env.ADMIN_EMAIL = 'admin@example.invalid';
  const deletedIds: number[] = [];
  const pool = {
    query: async (sql: string, values: unknown[] = []) => {
      assert.match(sql, /DELETE FROM form_submissions/);
      assert.doesNotMatch(sql, /channel\s*=/i);
      if (/WHERE id = ANY\(\$1::int\[\]\)/.test(sql)) {
        const ids = values[0] as number[];
        assert.deepEqual(ids, [42, 43, 45]);
        const deleted = ids.filter((id) => [42, 43, 44].includes(id));
        deletedIds.push(...deleted);
        return { rows: deleted.map((id) => ({ id })), rowCount: deleted.length };
      }
      assert.match(sql, /WHERE id = \$1/);
      const id = Number(values[0]);
      if ([42, 43, 44].includes(id)) {
        deletedIds.push(id);
        return { rows: [{ id }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
  } as unknown as Pool;

  const unauthenticatedApp = express();
  unauthenticatedApp.use(express.json());
  unauthenticatedApp.use('/api/admin/form-submissions', createAdminFormSubmissionRouter(pool));

  const adminApp = express();
  adminApp.use(express.json());
  adminApp.use((request, _response, next) => {
    Object.assign(request as AuthRequest, {
      authUser: {
        id: 'admin-1',
        email: process.env.ADMIN_EMAIL,
        first_name: 'IPT One',
        last_name: 'Admin',
        whatsapp_number: '',
        role: 'admin',
        is_active: true,
        email_verified_at: new Date().toISOString(),
      },
    });
    next();
  });
  adminApp.use('/api/admin/form-submissions', createAdminFormSubmissionRouter(pool));

  try {
    await withServer(unauthenticatedApp, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/admin/form-submissions/42`, { method: 'DELETE' });
      assert.equal(response.status, 401);
      const bulkResponse = await fetch(`${baseUrl}/api/admin/form-submissions/bulk-delete`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ids: [42, 43] }),
      });
      assert.equal(bulkResponse.status, 401);
    });

    await withServer(adminApp, async (baseUrl) => {
      const emptyBulk = await fetch(`${baseUrl}/api/admin/form-submissions/bulk-delete`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ids: [] }),
      });
      assert.equal(emptyBulk.status, 400);
      const invalidBulk = await fetch(`${baseUrl}/api/admin/form-submissions/bulk-delete`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ids: [42, '43'] }),
      });
      assert.equal(invalidBulk.status, 400);
      const bulkDeleted = await fetch(`${baseUrl}/api/admin/form-submissions/bulk-delete`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ids: [42, 42, 43, 45] }),
      });
      assert.equal(bulkDeleted.status, 200);
      assert.deepEqual(await bulkDeleted.json(), { deletedIds: [42, 43], count: 2 });
      const invalid = await fetch(`${baseUrl}/api/admin/form-submissions/not-an-id`, { method: 'DELETE' });
      assert.equal(invalid.status, 400);
      const missing = await fetch(`${baseUrl}/api/admin/form-submissions/45`, { method: 'DELETE' });
      assert.equal(missing.status, 404);
      for (const id of [42, 43, 44]) {
        const deleted = await fetch(`${baseUrl}/api/admin/form-submissions/${id}`, { method: 'DELETE' });
        assert.equal(deleted.status, 200);
        assert.deepEqual(await deleted.json(), { deleted: true });
      }
    });
    assert.deepEqual(deletedIds, [42, 43, 42, 43, 44]);
  } finally {
    if (previousAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = previousAdminEmail;
  }
});
