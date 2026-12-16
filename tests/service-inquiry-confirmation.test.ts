import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { test } from 'node:test';
import type { Pool } from 'pg';
import { FORMSPREE_FORWARD_URL } from '../config';
import { createFormSubmissionRouter } from '../server/formSubmissions';

const withServer = async (app: express.Express, run: (baseUrl: string) => Promise<void>) => {
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
};

const validServiceInquiry = {
  name: 'Sample Customer',
  company: 'Example Company',
  email: 'customer@example.invalid',
  phone: '0120000000',
  whatsapp_number: '0836000152',
  message: 'Please contact me about hosted PBX services.',
  privacy: 'accepted',
  _subject: 'New Service Inquiry: Hosted PBX',
};

const createPool = (updates: { status: string; failures: string[] }[]) => ({
  query: async (sql: string, values: unknown[] = []) => {
    if (sql.includes('INSERT INTO form_submissions')) return { rows: [{ id: 12 }], rowCount: 1 };
    if (sql.includes('UPDATE form_submissions SET delivery_status')) {
      updates.push({ status: String(values[0]), failures: values[1] as string[] });
      return { rows: [], rowCount: 1 };
    }
    throw new Error(`Unexpected SQL in test: ${sql}`);
  },
}) as unknown as Pool;

test('a service enquiry customer copy is sent before native success is shown', async () => {
  const updates: { status: string; failures: string[] }[] = [];
  const events: string[] = [];
  let confirmationFields: Record<string, unknown> | undefined;
  const app = express();
  app.use(express.urlencoded({ extended: true }));
  app.use('/api/form-submissions', createFormSubmissionRouter(
    createPool(updates),
    async () => {
      events.push('sales');
      return { configured: true, sent: true, recipientCount: 1 };
    },
    async (_pool, fields) => {
      events.push('customer');
      confirmationFields = fields;
      return { configured: true, sent: true };
    },
  ));

  await withServer(app, async (baseUrl) => {
    const body = new URLSearchParams(validServiceInquiry).toString();
    const response = await fetch(`${baseUrl}/api/form-submissions/forward`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Referer: `${baseUrl}/services/hosted-pbx`,
      },
      body,
    });
    const html = await response.text();

    assert.equal(response.status, 200);
    assert.match(html, /A copy was emailed to customer@example\.invalid/);
    assert.deepEqual(events, ['sales', 'customer']);
  });

  assert.equal(confirmationFields?.email, validServiceInquiry.email);
  assert.deepEqual(updates, [{ status: 'sent', failures: [] }]);
});

test('a service enquiry does not report success when its customer copy fails', async () => {
  const updates: { status: string; failures: string[] }[] = [];
  const events: string[] = [];
  const httpFetch = globalThis.fetch;
  const previousFetch = globalThis.fetch;
  const forwarded: string[] = [];
  globalThis.fetch = async (input) => {
    forwarded.push(String(input));
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  const app = express();
  app.use(express.urlencoded({ extended: true }));
  app.use('/api/form-submissions', createFormSubmissionRouter(
    createPool(updates),
    async () => ({ configured: false, sent: false, recipientCount: 0 }),
    async () => {
      events.push('customer');
      return { configured: true, sent: false };
    },
  ));

  try {
    await withServer(app, async (baseUrl) => {
      const body = new URLSearchParams(validServiceInquiry).toString();
      const response = await httpFetch(`${baseUrl}/api/form-submissions/forward`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Referer: `${baseUrl}/services/hosted-pbx`,
        },
        body,
      });
      const html = await response.text();

      assert.equal(response.status, 502);
      assert.match(html, /couldn’t email your copy/i);
      assert.doesNotMatch(html, /Thank you — we received your request/);
    });
  } finally {
    globalThis.fetch = previousFetch;
  }

  assert.deepEqual(forwarded, [FORMSPREE_FORWARD_URL]);
  assert.deepEqual(events, ['customer']);
  assert.deepEqual(updates, [{ status: 'delivery_failed', failures: ['customer_confirmation'] }]);
});

test('order and affiliate submissions do not use the service enquiry customer-copy flow', async () => {
  const updates: { status: string; failures: string[] }[] = [];
  let confirmationCalls = 0;
  const app = express();
  app.use(express.json());
  app.use('/api/form-submissions', createFormSubmissionRouter(
    createPool(updates),
    async () => ({ configured: true, sent: true, recipientCount: 1 }),
    async () => {
      confirmationCalls += 1;
      return { configured: true, sent: true };
    },
  ));

  await withServer(app, async (baseUrl) => {
    for (const _subject of ['New Order: Number Porting', 'Affiliate Referral Submission']) {
      const response = await fetch(`${baseUrl}/api/form-submissions/forward`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...validServiceInquiry,
          _subject,
        }),
      });
      assert.equal(response.status, 200);
    }
  });

  assert.equal(confirmationCalls, 0);
  assert.deepEqual(updates, [
    { status: 'sent', failures: [] },
    { status: 'sent', failures: [] },
  ]);
});
