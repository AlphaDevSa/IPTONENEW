import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import type { Pool } from 'pg';
import { test } from 'node:test';
import type { AuthRequest, AuthUser } from '../server/auth';
import { createAdminSubmissionEmailRouter } from '../server/submissionEmailAdmin';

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

test('admin website email templates load defaults, save changes, and validate test requests', async () => {
  const saved = new Map<string, {
    form_key: string;
    recipient_type: string;
    subject: string;
    html_body: string;
    updated_at: string;
  }>();
  const pool = {
    query: async (sql: string, values: unknown[] = []) => {
      if (sql.includes('FROM submission_email_templates')) {
        return { rows: [...saved.values()], rowCount: saved.size };
      }
      if (sql.includes('INSERT INTO submission_email_templates')) {
        const [formKey, recipient, subject, htmlBody] = values as [string, string, string, string];
        const row = {
          form_key: formKey,
          recipient_type: recipient,
          subject,
          html_body: htmlBody,
          updated_at: new Date().toISOString(),
        };
        saved.set(`${formKey}:${recipient}`, row);
        return { rows: [row], rowCount: 1 };
      }
      if (sql.includes('SELECT encrypted_payload FROM affiliate_smtp_settings')) return { rows: [], rowCount: 0 };
      throw new Error(`Unexpected SQL in test: ${sql}`);
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/admin/submission-email-templates', (request, _response, next) => {
    (request as AuthRequest).authUser = {
      id: 'admin',
      email: 'admin@example.test',
      first_name: 'Admin',
      last_name: 'Test',
      whatsapp_number: '',
      role: 'admin',
      is_active: true,
      email_verified_at: null,
    } satisfies AuthUser;
    next();
  });
  app.use('/api/admin/submission-email-templates', createAdminSubmissionEmailRouter(pool));

  const previousAdminEmail = process.env.ADMIN_EMAIL;
  process.env.ADMIN_EMAIL = 'admin@example.test';
  try {
    await withServer(app, async (baseUrl) => {
    const getResponse = await fetch(`${baseUrl}/api/admin/submission-email-templates`);
    assert.equal(getResponse.status, 200);
    const initial = await getResponse.json() as {
      templates: { formKey: string; recipient: string; subject: string; htmlBody: string }[];
      smtpConfigured: boolean;
    };
    assert.equal(initial.templates.length, 10);
    assert.equal(initial.smtpConfigured, false);
    assert.ok(initial.templates.find((template) =>
      template.formKey === 'coverage-check' && template.recipient === 'sales')?.htmlBody.includes('{{fields_html}}'));
    const defaultCustomer = initial.templates.find((template) =>
      template.formKey === 'coverage-check' && template.recipient === 'customer')?.htmlBody || '';
    assert.ok(defaultCustomer.includes('https://iptone.co.za/images/Logo2.png'));
    assert.ok(defaultCustomer.includes('info@iptone.co.za'));
    assert.ok(!defaultCustomer.includes('admin@iptone.co.za'));

    const saveResponse = await fetch(`${baseUrl}/api/admin/submission-email-templates/coverage-check/sales`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subject: 'Coverage received: {{city}}', htmlBody: '<p>{{fields_html}}</p>' }),
    });
    assert.equal(saveResponse.status, 200);

    const reloaded = await (await fetch(`${baseUrl}/api/admin/submission-email-templates`)).json() as typeof initial;
    assert.equal(reloaded.templates.find((template) =>
      template.formKey === 'coverage-check' && template.recipient === 'sales')?.subject, 'Coverage received: {{city}}');

    const saveCustomerResponse = await fetch(`${baseUrl}/api/admin/submission-email-templates/service-inquiry/customer`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subject: 'We received your request', htmlBody: '<html><body><main><h1>Custom customer message</h1></main></body></html>' }),
    });
    assert.equal(saveCustomerResponse.status, 200);
    const customerHtml = saved.get('service-inquiry:customer')?.html_body || '';
    assert.ok(customerHtml.includes('Logo2.png'));
    assert.ok(customerHtml.includes('info@iptone.co.za'));
    assert.ok(!customerHtml.includes('admin@iptone.co.za'));

    const invalidResponse = await fetch(`${baseUrl}/api/admin/submission-email-templates/not-a-form/sales`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subject: 'Invalid', htmlBody: '<p>Invalid</p>' }),
    });
    assert.equal(invalidResponse.status, 400);

    const testResponse = await fetch(`${baseUrl}/api/admin/submission-email-templates/coverage-check/sales/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: 'admin@example.test', subject: 'Test', htmlBody: '<p>Test</p>' }),
    });
    assert.equal(testResponse.status, 503);
    });
  } finally {
    if (previousAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = previousAdminEmail;
  }
});
