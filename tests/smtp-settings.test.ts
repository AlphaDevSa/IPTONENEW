import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeSubmissionRecipients } from '../server/smtpSettings';

test('submission recipients are trimmed, lowercased and deduplicated', () => {
  assert.deepEqual(
    normalizeSubmissionRecipients([' info@iptone.co.za ', 'ADMIN@IPTONE.CO.ZA', 'admin@iptone.co.za']),
    ['info@iptone.co.za', 'admin@iptone.co.za'],
  );
});

test('submission recipients reject invalid addresses, empty lists and excessive lists', () => {
  assert.equal(normalizeSubmissionRecipients([]), null);
  assert.equal(normalizeSubmissionRecipients(['valid@example.com', 'not-an-email']), null);
  assert.equal(normalizeSubmissionRecipients(Array.from({ length: 21 }, (_, index) => `person${index}@example.com`)), null);
});
