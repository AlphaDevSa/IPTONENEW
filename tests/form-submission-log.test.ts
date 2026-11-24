import assert from 'node:assert/strict';
import test from 'node:test';
import { recordAttributedReferralLead, sanitizeSubmissionFields } from '../server/formSubmissions';

test('submission capture excludes credentials and bank details', () => {
  const fields = sanitizeSubmissionFields({
    name: 'Browser test',
    email: 'test@example.invalid',
    password: 'never store this',
    resetToken: 'never store this either',
    bankName: 'Example Bank',
    accountNumber: '12345678',
    _captureToken: 'internal',
  });

  assert.deepEqual(fields, {
    name: 'Browser test',
    email: 'test@example.invalid',
  });
});

test('submission capture limits field length and total stored size', () => {
  const fields = sanitizeSubmissionFields({ message: 'x'.repeat(5000) });
  assert.equal(fields.message.length, 4000);
  assert.throws(
    () => sanitizeSubmissionFields(Object.fromEntries(Array.from({ length: 9 }, (_, index) => [`field${index}`, 'x'.repeat(4000)]))),
    /too large/i,
  );
});

test('attributed lead events are created from completed submission data', async () => {
  const calls: { query: string; values: unknown[] }[] = [];
  const pool = {
    query: async (query: string, values: unknown[]) => {
      calls.push({ query, values });
      return { rowCount: 1 };
    },
  };

  await recordAttributedReferralLead(pool as never, {
    affiliate_ref: 'ipt-demo-123',
    affiliate_source: 'partner',
    affiliate_campaign: 'winter',
    affiliate_landing_path: '/services',
  }, '/contact');

  assert.equal(calls.length, 1);
  assert.match(calls[0].query, /SELECT id, 'lead'/);
  assert.equal(calls[0].values[0], 'IPT-DEMO-123');
  assert.equal(calls[0].values[1], '/services');
});

test('direct submissions without a referral do not create attributed leads', async () => {
  let called = false;
  const pool = { query: async () => { called = true; return { rowCount: 0 }; } };
  await recordAttributedReferralLead(pool as never, { name: 'Direct customer' }, '/contact');
  assert.equal(called, false);
});
