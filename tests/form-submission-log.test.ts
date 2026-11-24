import assert from 'node:assert/strict';
import test from 'node:test';
import { sanitizeSubmissionFields } from '../server/formSubmissions';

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
