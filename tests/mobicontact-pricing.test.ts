import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateMobiContactEstimate,
  MOBICONTACT_AREA_CODES,
  MOBICONTACT_MINUTE_BUNDLES,
} from '../mobiContactPricing';
import { orderEmailInput } from '../server/email';

test('MobiContact monthly order estimate includes seats, line rental, and one bundle', () => {
  const estimate = calculateMobiContactEstimate({
    seats: 2,
    numberCount: 1,
    rentalFrequency: 'monthly',
    numberSetup: 'new',
    minuteBundle: 500,
  });

  assert.equal(estimate.seatTotal, 550);
  assert.equal(estimate.rentalTotal, 49);
  assert.equal(estimate.portingTotal, 0);
  assert.equal(estimate.monthlyRecurring, 798);
  assert.equal(estimate.upfrontTotal, 0);
  assert.equal(estimate.dueNow, 798);
});

test('MobiContact supports the 100-minute monthly bundle at R49', () => {
  const estimate = calculateMobiContactEstimate({
    seats: 1,
    numberCount: 1,
    rentalFrequency: 'monthly',
    numberSetup: 'new',
    minuteBundle: 100,
  });

  assert.equal(estimate.bundleTotal, 49);
  assert.equal(estimate.monthlyRecurring, 373);
  assert.equal(estimate.dueNow, 373);
});

test('server accepts and recalculates the MobiContact 100-minute R49 bundle', () => {
  const result = orderEmailInput({
    formKey: 'mobicontact',
    fields: {
      name: 'Test Contact',
      company: 'Example Business',
      email: 'contact@example.test',
      telephone: '0105550100',
      whatsapp_number: '0836000152',
      seats: '1',
      number_setup_type: 'new',
      area_code: '010',
      line_rental_frequency: 'monthly',
      minute_bundle: '100 minutes - R49 per month',
    },
  });

  assert.ok(result);
  assert.equal(result.fields.minute_bundle, '100 minutes - R49.00 per month');
  assert.equal(result.fields.total_due_now, 'R373.00');
  assert.equal(result.fields.monthly_recurring, 'R373.00');
});

test('MobiContact porting estimate separates annual rental and port fees from monthly charges', () => {
  const estimate = calculateMobiContactEstimate({
    seats: 3,
    numberCount: 2,
    rentalFrequency: 'yearly',
    numberSetup: 'port',
    minuteBundle: 500,
  });

  assert.equal(estimate.seatTotal, 825);
  assert.equal(estimate.rentalTotal, 398);
  assert.equal(estimate.portingTotal, 400);
  assert.equal(estimate.monthlyRecurring, 1024);
  assert.equal(estimate.upfrontTotal, 798);
  assert.equal(estimate.dueNow, 1822);
});

test('MobiContact applies the whole-order porting discount at three numbers', () => {
  const estimate = calculateMobiContactEstimate({
    seats: 3,
    numberCount: 3,
    rentalFrequency: 'yearly',
    numberSetup: 'port',
    minuteBundle: 500,
  });

  assert.equal(estimate.portingTotal, 450);
  assert.equal(estimate.rentalTotal, 597);
  assert.equal(estimate.monthlyRecurring, 1024);
  assert.equal(estimate.upfrontTotal, 1047);
  assert.equal(estimate.dueNow, 2071);
});

test('MobiContact order uses the published area codes and minute bundle price points', () => {
  assert.equal(MOBICONTACT_AREA_CODES.includes('011'), false);
  assert.equal(MOBICONTACT_AREA_CODES[0], '010');
  assert.ok(MOBICONTACT_AREA_CODES.includes('087'));
  assert.deepEqual(MOBICONTACT_MINUTE_BUNDLES, [
    { minutes: 100, price: 49 },
    { minutes: 250, price: 99 },
    { minutes: 500, price: 199 },
    { minutes: 750, price: 289 },
    { minutes: 1000, price: 395 },
    { minutes: 2000, price: 790 },
    { minutes: 2500, price: 980 },
    { minutes: 5000, price: 1750 },
    { minutes: 10000, price: 2950 },
  ]);
});
