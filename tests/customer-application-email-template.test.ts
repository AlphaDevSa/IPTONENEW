import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import type { Request } from 'express';
import { Pool } from 'pg';
import test from 'node:test';
import {
  createAdminCustomerApplicationEmailTemplateRouter,
  defaultCustomerApplicationCompletionTemplate,
} from '../server/email';

test('customer application email template can be read and saved by an admin', async () => {
  let saved: { subject: string; html_body: string; updated_at: string } | null = null;
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      if (sql.includes('INSERT INTO customer_application_email_templates')) {
        saved = {
          subject: String(values?.[0]),
          html_body: String(values?.[1]),
          updated_at: '2026-12-17T10:00:00.000Z',
        };
        return { rows: [saved], rowCount: 1 };
      }
      return { rows: saved ? [saved] : [], rowCount: saved ? 1 : 0 };
    },
  } as unknown as Pool;

  const app = express();
  app.use(express.json());
  app.use((request, _response, next) => {
    (request as Request & { authUser?: { id: string; role: 'admin' } }).authUser = {
      id: 'admin-test',
      role: 'admin',
    };
    next();
  });
  app.use('/api/admin/customer-application-email', createAdminCustomerApplicationEmailTemplateRouter(pool));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}/api/admin/customer-application-email/template`;

  try {
    const initialResponse = await fetch(baseUrl);
    assert.equal(initialResponse.status, 200);
    const initial = await initialResponse.json() as { template: { subject: string; htmlBody: string } };
    assert.equal(initial.template.subject, defaultCustomerApplicationCompletionTemplate.subject);
    assert.match(initial.template.htmlBody, /1052989314/);
    assert.match(initial.template.htmlBody, /If you have questions, reply to this email/);
    assert.match(initial.template.htmlBody, /href="https:\/\/wa\.me\/27735491101"/);
    assert.match(initial.template.htmlBody, /href="https:\/\/wa\.me\/27836000152"/);
    assert.equal((initial.template.htmlBody.match(/Send proof of payment to/g) || []).length, 1);
    assert.ok(initial.template.htmlBody.indexOf('Send proof of payment to') > initial.template.htmlBody.lastIndexOf('Nedbank'));

    const invalidResponse = await fetch(baseUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subject: 'Order receipt', htmlBody: '<p>Missing required dynamic fields</p>' }),
    });
    assert.equal(invalidResponse.status, 400);

    const repeatedInstruction = 'Send proof of payment to admin@iptone.co.za or on WhatsApp 0735491101.';
    const htmlBody = `<p>{{order_reference}}</p>{{order_summary_html}}<p>{{amount_due_now}} · {{monthly_recurring}}</p><table data-iptone-bank-details="true"><tr><td>Capitec ${repeatedInstruction}</td></tr><tr><td>FNB ${repeatedInstruction}</td></tr><tr><td>Nedbank details ${repeatedInstruction}</td></tr></table>`;
    const saveResponse = await fetch(baseUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subject: 'Order received {{order_reference}}', htmlBody }),
    });
    assert.equal(saveResponse.status, 200);
    const savedResult = await saveResponse.json() as { saved: boolean; template: { htmlBody: string } };
    assert.equal(savedResult.saved, true);
    assert.match(savedResult.template.htmlBody, /Nedbank details/);
    assert.match(savedResult.template.htmlBody, /If you have questions, reply to this email/);
    assert.equal((savedResult.template.htmlBody.match(/data-iptone-customer-footer="true"/g) || []).length, 1);
    assert.equal((savedResult.template.htmlBody.match(/Send proof of payment to/g) || []).length, 1);
    assert.ok(savedResult.template.htmlBody.indexOf('Send proof of payment to') > savedResult.template.htmlBody.lastIndexOf('Nedbank'));

    const reloadedResponse = await fetch(baseUrl);
    const reloaded = await reloadedResponse.json() as { template: { subject: string; htmlBody: string } };
    assert.equal(reloaded.template.subject, 'Order received {{order_reference}}');
    assert.match(reloaded.template.htmlBody, /Nedbank details/);
    assert.equal((reloaded.template.htmlBody.match(/data-iptone-customer-footer="true"/g) || []).length, 1);
    assert.equal((reloaded.template.htmlBody.match(/Send proof of payment to/g) || []).length, 1);
  } finally {
    server.close();
    await once(server, 'close');
  }
});
