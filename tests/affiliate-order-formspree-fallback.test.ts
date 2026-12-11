import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import type { Pool } from 'pg';
import test from 'node:test';
import { createFormSubmissionRouter } from '../server/formSubmissions';

test('Formspree order fallback forwards server-verified affiliate details from the saved order', async () => {
  const storedFields = {
    name: 'Alex Customer',
    email: 'customer@example.test',
    contactNumber: '0105550100',
    _subject: 'New Landline numbers order',
    affiliate_status: 'Verified affiliate referral',
    affiliate_ref: 'IPT-REAL-14',
    affiliate_name: 'Verified Affiliate',
    affiliate_email: 'verified@example.test',
    affiliate_company: 'Verified Company',
    affiliate_phone: '0827654321',
  };
  let forwardedFields: Record<string, string> | undefined;
  let savedSourcePath = '';
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      if (sql.includes('SELECT id, fields, channel, source_path FROM form_submissions')) {
        assert.deepEqual(values, ['order-capture-token']);
        return {
          rows: [{
            id: 123,
            fields: storedFields,
            channel: 'order_email',
            source_path: '/services/landline-numbers',
          }],
          rowCount: 1,
        };
      }
      if (sql.includes('UPDATE form_submissions SET delivery_status')) {
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO referral_events')) {
        savedSourcePath = String(values?.[1] || '');
        return { rows: [], rowCount: 1 };
      }
      throw new Error(`Unexpected pool query: ${sql}`);
    },
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/form-submissions', createFormSubmissionRouter(
    pool,
    async (_pool, fields, sourcePath) => {
      forwardedFields = Object.fromEntries(
        Object.entries(fields).map(([key, value]) => [key, String(value ?? '')]),
      );
      assert.equal(sourcePath, '/services/landline-numbers');
      return { configured: true, sent: true, recipientCount: 1 };
    },
  ));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/form-submissions/forward`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Alex Customer',
        email: 'customer@example.test',
        contactNumber: '0105550100',
        affiliate_ref: 'IPT-SPOOFED',
        affiliate_name: 'Spoofed Identity',
        _captureToken: 'order-capture-token',
      }),
    });

    assert.equal(response.status, 200);
    assert.deepEqual(forwardedFields, storedFields);
    assert.equal(forwardedFields?.affiliate_name, 'Verified Affiliate');
    assert.notEqual(forwardedFields?.affiliate_ref, 'IPT-SPOOFED');
    assert.equal(savedSourcePath, '/services/landline-numbers');
  } finally {
    server.close();
    await once(server, 'close');
  }
});
