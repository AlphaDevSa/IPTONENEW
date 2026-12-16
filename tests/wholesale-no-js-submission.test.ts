import assert from 'node:assert/strict';
import { createServer, request as sendHttpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { test } from 'node:test';
import type { Pool } from 'pg';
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

const postForm = (url: string, fields: Record<string, string>, referer: string) =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    const body = new URLSearchParams(fields).toString();
    const request = sendHttpRequest(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(body),
        Referer: referer,
      },
    }, (response) => {
      let responseBody = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => { responseBody += chunk; });
      response.on('end', () => resolve({ status: response.statusCode || 0, body: responseBody }));
    });
    request.on('error', reject);
    request.end(body);
  });

const validForms = [
  {
    path: '/partners/wholesale',
    fields: {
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
    },
  },
  {
    path: '/partners/wholesale/billing-platform',
    fields: {
      name: 'Sample Applicant',
      company: 'Example Telecoms',
      email: 'applicant@example.invalid',
      phone: '0120000000',
      whatsapp_number: '0836000152',
      message: 'Please arrange a wholesale billing platform demo.',
      privacy: 'accepted',
      _subject: 'New Service Inquiry: VoIP Billing Platform Demo',
    },
  },
  {
    path: '/partners/wholesale/voice-rates',
    fields: {
      name: 'Sample Applicant',
      company: 'Example Telecoms',
      email: 'applicant@example.invalid',
      phone: '0120000000',
      whatsapp_number: '0836000152',
      tier: 'Gold',
      message: 'Please send the current rate sheet.',
      privacy: 'accepted',
      _subject: 'New Service Inquiry: Wholesale Rate Sheet Request',
    },
  },
];

const createTestApp = (pool: Pool, received: Record<string, unknown>[]) => {
  const app = express();
  app.use(express.urlencoded({ extended: true }));
  app.use(express.json());
  app.use('/api/form-submissions', createFormSubmissionRouter(pool, async (_pool, fields, sourcePath) => {
    received.push({ ...fields, sourcePath });
    return { configured: true, sent: true, recipientCount: 1 };
  }, async (_pool, fields) => {
    received.push({ customerConfirmation: fields.email });
    return { configured: true, sent: true };
  }));
  return app;
};

test('all three wholesale forms can post without JavaScript and reach submission delivery', async () => {
  const inserts: unknown[][] = [];
  let nextId = 0;
  const alerts: { id: number; failure: string }[] = [];
  const pool = {
    query: async (sql: string, values: unknown[] = []) => {
      if (sql.includes('INSERT INTO form_submissions')) {
        inserts.push(values);
        return { rows: [{ id: ++nextId }], rowCount: 1 };
      }
      if (sql.includes('UPDATE form_submissions SET delivery_status')) return { rows: [], rowCount: 1 };
      throw new Error(`Unexpected SQL in test: ${sql}`);
    },
  } as unknown as Pool;
  const received: Record<string, unknown>[] = [];

  const app = express();
  app.use(express.urlencoded({ extended: true }));
  app.use(express.json());
  app.use('/api/form-submissions', createFormSubmissionRouter(
    pool,
    async (_pool, fields, sourcePath) => {
      received.push({ ...fields, sourcePath });
      return { configured: true, sent: true, recipientCount: 1 };
    },
    async (_pool, fields) => {
      received.push({ customerConfirmation: fields.email });
      return { configured: true, sent: true };
    },
    async (_pool, id, failure) => {
      alerts.push({ id, failure });
      return true;
    },
  ));

  await withServer(app, async (baseUrl) => {
    for (const form of validForms) {
      const result = await postForm(
        `${baseUrl}/api/form-submissions/forward`,
        form.fields,
        `${baseUrl}${form.path}`,
      );
      assert.equal(result.status, 200);
      assert.match(result.body, /Thank you — we received your request/);
    }
  });

  assert.equal(inserts.length, 3);
  assert.equal(received.length, 6);
  assert.deepEqual(received.filter(({ _subject }) => _subject).map(({ _subject }) => _subject), validForms.map(({ fields }) => fields._subject));
  assert.deepEqual(received.filter(({ customerConfirmation }) => customerConfirmation).map(({ customerConfirmation }) => customerConfirmation), validForms.map(({ fields }) => fields.email));
  assert.deepEqual(received.filter(({ sourcePath }) => sourcePath).map(({ sourcePath }) => sourcePath), validForms.map(({ path }) => path));
  assert.deepEqual(alerts, []);
});

test('wholesale forms do not report success when the customer copy cannot be sent', async () => {
  const statuses: string[] = [];
  const alerts: { id: number; failure: string }[] = [];
  const pool = {
    query: async (sql: string, values: unknown[] = []) => {
      if (sql.includes('INSERT INTO form_submissions')) return { rows: [{ id: statuses.length + 1 }], rowCount: 1 };
      if (sql.includes('UPDATE form_submissions SET delivery_status')) {
        statuses.push(String(values[0]));
        return { rows: [], rowCount: 1 };
      }
      throw new Error(`Unexpected SQL in test: ${sql}`);
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.urlencoded({ extended: true }));
  app.use('/api/form-submissions', createFormSubmissionRouter(
    pool,
    async () => ({ configured: true, sent: true, recipientCount: 1 }),
    async () => ({ configured: true, sent: false }),
    async (_pool, id, failure) => {
      alerts.push({ id, failure });
      return true;
    },
  ));

  await withServer(app, async (baseUrl) => {
    for (const form of validForms) {
      const result = await postForm(
        `${baseUrl}/api/form-submissions/forward`,
        form.fields,
        `${baseUrl}${form.path}`,
      );
      assert.equal(result.status, 502);
      assert.match(result.body, /couldn’t email your copy/i);
      assert.doesNotMatch(result.body, /Thank you — we received your request/);
    }
  });

  assert.deepEqual(statuses, ['delivery_failed', 'delivery_failed', 'delivery_failed']);
  assert.deepEqual(alerts, [
    { id: 1, failure: 'customer_confirmation' },
    { id: 2, failure: 'customer_confirmation' },
    { id: 3, failure: 'customer_confirmation' },
  ]);
});

test('wholesale sales notification failures alert the admin without form values', async () => {
  const alerts: { id: number; failure: string }[] = [];
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('INSERT INTO form_submissions')) return { rows: [{ id: 41 }], rowCount: 1 };
      if (sql.includes('UPDATE form_submissions SET delivery_status')) return { rows: [], rowCount: 1 };
      throw new Error(`Unexpected SQL in test: ${sql}`);
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/form-submissions', createFormSubmissionRouter(
    pool,
    async () => ({ configured: true, sent: false, recipientCount: 1 }),
    async () => ({ configured: true, sent: true }),
    async (_pool, id, failure) => {
      alerts.push({ id, failure });
      return true;
    },
  ));

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/form-submissions/forward`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...validForms[0].fields,
        email: 'private-applicant@example.test',
        companyName: 'Private Company Ltd',
      }),
    });
    assert.equal(response.status, 502);
  });

  assert.deepEqual(alerts, [{ id: 41, failure: 'sales_notification' }]);
  assert.equal(JSON.stringify(alerts).includes('private-applicant@example.test'), false);
  assert.equal(JSON.stringify(alerts).includes('Private Company Ltd'), false);
});

test('invalid wholesale posts show specific feedback and are not delivered', async () => {
  let inserted = false;
  const pool = {
    query: async (sql: string) => {
      if (sql.includes('INSERT INTO form_submissions')) {
        inserted = true;
        return { rows: [{ id: 1 }], rowCount: 1 };
      }
      throw new Error(`Unexpected SQL in test: ${sql}`);
    },
  } as unknown as Pool;
  const received: Record<string, unknown>[] = [];

  await withServer(createTestApp(pool, received), async (baseUrl) => {
    const invalidCases = [
      {
        path: '/partners/wholesale',
        fields: { _subject: 'New Wholesale Partner Application: New applicant' },
        feedback: /Company name is required/,
      },
      {
        path: '/partners/wholesale/billing-platform',
        fields: {
          name: 'Sample Applicant',
          company: 'Example Telecoms',
          email: 'not-an-email',
          phone: '0120000000',
          _subject: 'New Service Inquiry: VoIP Billing Platform Demo',
        },
        feedback: /Enter a valid email address/,
      },
      {
        path: '/partners/wholesale/voice-rates',
        fields: {
          name: 'Sample Applicant',
          company: 'Example Telecoms',
          email: 'applicant@example.invalid',
          phone: '0120000000',
          privacy: 'accepted',
          _subject: 'New Service Inquiry: Wholesale Rate Sheet Request',
        },
        feedback: /Select a monthly volume tier/,
      },
      {
        path: '/services/hosted-pbx',
        fields: {
          name: 'Sample Applicant',
          company: 'Example Telecoms',
          email: 'applicant@example.invalid',
          phone: '0120000000',
          message: 'Please contact me about hosted PBX services.',
          privacy: 'accepted',
          _subject: 'New Service Inquiry: Hosted PBX',
        },
        feedback: /WhatsApp number is required/,
      },
      {
        path: '/contact',
        fields: {
          name: 'Sample Applicant',
          email: 'applicant@example.invalid',
          phone: '0120000000',
          interest: 'Hosted PBX',
          message: 'Please contact me about hosted PBX services.',
          privacy: 'accepted',
          _subject: 'New Website Inquiry: Hosted PBX',
        },
        feedback: /WhatsApp number is required/,
      },
      {
        path: '/services/fibre',
        fields: {
          service: 'Fibre',
          name: 'Sample Applicant',
          _replyto: 'applicant@example.invalid',
          phone: '0120000000',
          package: '100 Mbps',
          location: 'Pretoria',
          message: 'Please check the fibre availability.',
          _subject: 'Fibre Package Request',
        },
        feedback: /WhatsApp number is required/,
      },
    ];

    for (const invalidCase of invalidCases) {
      const result = await postForm(
        `${baseUrl}/api/form-submissions/forward`,
        invalidCase.fields,
        `${baseUrl}${invalidCase.path}`,
      );
      assert.equal(result.status, 400);
      assert.match(result.body, /Check your request details/);
      assert.match(result.body, invalidCase.feedback);
      assert.match(result.body, /We did not send your request/);
    }
  });

  assert.equal(inserted, false);
  assert.equal(received.length, 0);
});
