import assert from 'node:assert/strict';
import test from 'node:test';
import type { Pool } from 'pg';
import {
  retryWholesaleSubmissionDelivery,
  type FormSubmissionStatus,
} from '../server/formSubmissions';
import type { SubmissionDeliveryFailure } from '../server/submissionEmail';

const wholesaleSubmission = {
  form_name: 'New Wholesale Partner Application',
  source_path: '/partners/wholesale',
  fields: {
    _subject: 'New Wholesale Partner Application',
    companyName: 'Example Networks',
    email: 'buyer@example.test',
  },
  channel: 'formspree' as const,
  delivery_status: 'delivery_failed' as FormSubmissionStatus,
  delivery_failures: ['customer_confirmation'] as SubmissionDeliveryFailure[],
};

const mockPool = (
  submission = wholesaleSubmission,
  claimRowCount = 1,
) => {
  const updates: unknown[][] = [];
  const queries: string[] = [];
  const pool = {
    query: async (sql: string, values: unknown[] = []) => {
      queries.push(sql);
      if (sql.includes('SELECT form_name')) return { rows: [submission], rowCount: 1 };
      if (sql.includes("SET delivery_status = 'email_pending'")) {
        return { rows: claimRowCount ? [{ id: 12 }] : [], rowCount: claimRowCount };
      }
      if (sql.includes('UPDATE form_submissions SET delivery_status = $1')) {
        updates.push(values);
        return { rows: [], rowCount: 1 };
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
  return { pool: pool as unknown as Pool, updates, queries };
};

test('customer confirmation retry sends only that email and clears its failure label', async () => {
  const { pool, updates } = mockPool();
  let confirmationCalls = 0;
  let notificationCalls = 0;

  const result = await retryWholesaleSubmissionDelivery(
    pool,
    12,
    'customer_confirmation',
    async () => {
      notificationCalls += 1;
      return { configured: true, sent: true, recipientCount: 1 };
    },
    async (_pool, fields) => {
      confirmationCalls += 1;
      assert.equal(fields.email, 'buyer@example.test');
      return { configured: true, sent: true };
    },
  );

  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { delivery_status: 'sent', delivery_failures: [] });
  assert.equal(confirmationCalls, 1);
  assert.equal(notificationCalls, 0);
  assert.deepEqual(updates, [['sent', [], 12]]);
});

test('sales notification retry sends only the sales email', async () => {
  const { pool, updates } = mockPool({
    ...wholesaleSubmission,
    delivery_failures: ['sales_notification'],
  });
  let confirmationCalls = 0;
  let notificationCalls = 0;

  const result = await retryWholesaleSubmissionDelivery(
    pool,
    12,
    'sales_notification',
    async (_pool, fields, sourcePath, formName) => {
      notificationCalls += 1;
      assert.equal(fields.companyName, 'Example Networks');
      assert.equal(sourcePath, '/partners/wholesale');
      assert.equal(formName, 'New Wholesale Partner Application');
      return { configured: true, sent: true, recipientCount: 2 };
    },
    async () => {
      confirmationCalls += 1;
      return { configured: true, sent: true };
    },
  );

  assert.equal(result.status, 200);
  assert.equal(notificationCalls, 1);
  assert.equal(confirmationCalls, 0);
  assert.deepEqual(updates, [['sent', [], 12]]);
});

test('retry failures keep the failure label and never expose provider details', async () => {
  const { pool, updates } = mockPool({
    ...wholesaleSubmission,
    delivery_failures: ['sales_notification'],
  });
  const alerts: { id: number; failure: string }[] = [];

  const result = await retryWholesaleSubmissionDelivery(
    pool,
    12,
    'sales_notification',
    async () => {
      throw new Error('SMTP password and provider response');
    },
    async () => ({ configured: true, sent: true }),
    async (_pool, id, failure) => {
      alerts.push({ id, failure });
      return true;
    },
  );

  assert.equal(result.status, 502);
  assert.deepEqual(result.body, { error: 'The email could not be resent. Check the delivery settings and try again.' });
  assert.equal(JSON.stringify(result.body).includes('SMTP'), false);
  assert.deepEqual(updates, [['delivery_failed', ['sales_notification'], 12]]);
  assert.deepEqual(alerts, [{ id: 12, failure: 'sales_notification' }]);
});

test('retry claim prevents duplicate sends and non-wholesale records are rejected', async () => {
  const concurrent = mockPool(wholesaleSubmission, 0);
  let sendCalls = 0;
  const conflict = await retryWholesaleSubmissionDelivery(
    concurrent.pool,
    12,
    'customer_confirmation',
    async () => {
      sendCalls += 1;
      return { configured: true, sent: true, recipientCount: 1 };
    },
  );
  assert.equal(conflict.status, 409);
  assert.equal(sendCalls, 0);

  const unrelated = mockPool({
    ...wholesaleSubmission,
    fields: { ...wholesaleSubmission.fields, _subject: 'Contact form' },
  });
  const rejected = await retryWholesaleSubmissionDelivery(unrelated.pool, 12, 'customer_confirmation');
  assert.equal(rejected.status, 400);
  assert.equal(unrelated.queries.some((query) => query.includes("SET delivery_status = 'email_pending'")), false);
});
