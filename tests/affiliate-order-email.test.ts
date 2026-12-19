import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import type { Pool } from 'pg';
import test from 'node:test';
import { createOrderEmailRouter } from '../server/email';
import { createSmtpTransporter } from '../server/smtpSettings';

test('verified affiliate order details go to admin but never to the customer email', async () => {
  const originalEnv = {
    smtpUrl: process.env.SMTP_URL,
    smtpFrom: process.env.SMTP_FROM,
    salesEmail: process.env.ORDER_SALES_EMAIL,
  };
  process.env.SMTP_URL = 'smtp://test-user:test-password@mail.example.test:587';
  process.env.SMTP_FROM = 'orders@example.test';
  process.env.ORDER_SALES_EMAIL = 'sales@example.test';

  const savedSubmissions: Record<string, string>[] = [];
  const attributionValues: unknown[][] = [];
  const sent: Array<{ to: string; html: string }> = [];
  let verificationChecks = 0;
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      if (sql.includes('FROM referral_profiles')) {
        assert.deepEqual(values, ['IPT-REAL-14']);
        return {
          rows: [{
            id: 14,
            referral_code: 'IPT-REAL-14',
            display_name: 'Verified Affiliate',
            email: 'verified@example.test',
            company_name: 'Verified Company',
            phone: '0827654321',
          }],
          rowCount: 1,
        };
      }
      if (sql.includes('INSERT INTO form_submissions')) {
        savedSubmissions.push(JSON.parse(String(values?.[4])) as Record<string, string>);
        return { rows: [{ id: 123 }], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO referral_order_attributions')) {
        attributionValues.push(values || []);
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('SELECT encrypted_payload FROM affiliate_smtp_settings')) {
        return { rows: [], rowCount: 0 };
      }
      if (sql.includes('SELECT subject, html_body, updated_at FROM order_email_templates')) {
        return { rows: [], rowCount: 0 };
      }
      return { rows: [], rowCount: 1 };
    },
  } as unknown as Pool;
  const createTestTransport = (() => ({
    sendMail: async (message: { to: string; html: string }) => {
      sent.push(message);
      return {};
    },
    close: () => undefined,
  })) as unknown as typeof createSmtpTransporter;

  const app = express();
  app.use(express.json());
  app.use('/api/order-emails', createOrderEmailRouter(
    pool,
    createTestTransport,
    async () => { verificationChecks += 1; return true; },
    async () => false,
  ));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/order-emails/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Referer: 'https://iptone.co.za/services/landline-numbers',
      },
      body: JSON.stringify({
        formKey: 'landline-numbers',
        fields: {
          name: 'Alex Customer',
          email: 'customer@example.test',
          contactNumber: '0105550100',
        whatsapp_number: '0836000152',
          number_setup_type: 'new',
          number_setup: 'New number',
          area_code: '021',
          numberRental: 'Monthly Line Rental - R49 Per Month',
          minuteBundle: '250 minutes',
          affiliate_ref: 'ipt-real-14',
          affiliate_name: 'Forged Name',
          affiliate_email: 'forged@example.test',
        },
      }),
    });

    assert.equal(response.status, 200);
    assert.equal(verificationChecks, 0);
    const salesEmail = sent.find((message) => message.to === 'sales@example.test');
    const customerEmail = sent.find((message) => message.to === 'customer@example.test');
    assert.ok(salesEmail);
    assert.ok(customerEmail);
    for (const adminOnlyValue of ['Verified Affiliate', 'verified@example.test', 'Verified Company', '0827654321', 'IPT-REAL-14']) {
      assert.ok(salesEmail.html.includes(adminOnlyValue), `sales email should include ${adminOnlyValue}`);
      assert.ok(!customerEmail.html.includes(adminOnlyValue), `customer email must not include ${adminOnlyValue}`);
    }
    assert.ok(!salesEmail.html.includes('Forged Name'));
    assert.ok(!salesEmail.html.includes('forged@example.test'));

    assert.equal(savedSubmissions.length, 1);
    assert.equal(savedSubmissions[0].affiliate_name, 'Verified Affiliate');
    assert.equal(savedSubmissions[0].affiliate_email, 'verified@example.test');
    assert.equal(savedSubmissions[0].affiliate_company, 'Verified Company');
    assert.equal(savedSubmissions[0].affiliate_phone, '0827654321');
    assert.equal(savedSubmissions[0].affiliate_ref, 'IPT-REAL-14');
    assert.equal(savedSubmissions[0].affiliate_status, 'Verified affiliate referral');
    assert.equal(savedSubmissions[0].affiliate_name.includes('Forged'), false);

    assert.equal(attributionValues.length, 1);
    assert.deepEqual(attributionValues[0], [
      123,
      14,
      'IPT-REAL-14',
      'Verified Affiliate',
      'verified@example.test',
      'Verified Company',
      '0827654321',
      'Alex Customer',
      'IPT-2026-000123',
      '/services/landline-numbers',
      '/services/landline-numbers',
    ]);
  } finally {
    server.close();
    await once(server, 'close');
    if (originalEnv.smtpUrl === undefined) delete process.env.SMTP_URL;
    else process.env.SMTP_URL = originalEnv.smtpUrl;
    if (originalEnv.smtpFrom === undefined) delete process.env.SMTP_FROM;
    else process.env.SMTP_FROM = originalEnv.smtpFrom;
    if (originalEnv.salesEmail === undefined) delete process.env.ORDER_SALES_EMAIL;
    else process.env.ORDER_SALES_EMAIL = originalEnv.salesEmail;
  }
});
