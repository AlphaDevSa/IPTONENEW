import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateAuthoritativeOrderPrice } from '../server/orderPricing';
import { orderEmailInput } from '../server/email';

const price = (key: string, fields: Record<string, string>) => {
  const result = calculateAuthoritativeOrderPrice(key as never, fields);
  assert.ok(result, `${key} should have a server-maintained price`);
  return result;
};

const newNumber = {
  number_setup_type: 'new',
  area_code: '010',
  ported_numbers: '',
  numberRental: 'Monthly Line Rental - R49 Per Month',
};

test('server pricing covers each active public order type', () => {
  assert.deepEqual(price('openserve-fibre', { plan_selection: 'Premium Fibre 20Mbps' }), {
    dueNowCents: 29900,
    monthlyRecurringCents: 64900,
    paymentFrequency: 'monthly',
  });
  assert.equal(price('ipt-pbx', { ...newNumber, extensions: '2' }).dueNowCents, 44700);
  assert.equal(price('hosted-extensions', {
    ...newNumber,
    plan_selection: 'Hosted PBX 10 (10 Extensions) - R750,00/month',
    minute_bundle: '250 minutes - R99 pm',
  }).monthlyRecurringCents, 89800);
  assert.equal(price('bicom-pbx', {
    ...newNumber,
    plan_selection: 'Hosted Extension (R89/user)',
    extensions: '2',
    minuteBundle: '250 minutes - R99 pm',
  }).dueNowCents, 32600);
  assert.equal(price('vodia-pbx', {
    ...newNumber,
    plan_selection: 'Hosted Extension (R89/user)',
    extensions: '2',
    minuteBundle: '250 minutes - R99 pm',
  }).monthlyRecurringCents, 32600);
  assert.equal(price('mobile-cli', {
    ...newNumber,
    cli_range: 'Network Neutral - 077',
    cli_qty: '3',
    minuteBundle: '250 minutes',
  }).monthlyRecurringCents, 36600);
  assert.equal(price('ucx-pbx', {
    ...newNumber,
    plan_selection: 'Per User / Per Seat (2 Seats @ R79/ea)',
    userQty: '2',
    minuteBundle: '250 minutes - R99 pm',
  }).dueNowCents, 30600);
  assert.equal(price('uxc-pbx', {
    ...newNumber,
    plan_selection: 'UXC Enterprise (2 Seats @ R89/ea)',
    userQty: '2',
  }).monthlyRecurringCents, 22700);
  assert.equal(price('yeastar-pbx', {
    ...newNumber,
    plan_selection: 'Yeastar Enterprise (5 Seats @ R89/ea)',
    userQty: '5',
    minuteBundle: '250 minutes - R99 pm',
  }).dueNowCents, 59300);
  assert.equal(price('vpbx', {
    ...newNumber,
    plan_selection: 'Starter Plan (R199/month)',
    extensionQty: '',
    minuteBundle: '250 minutes - R99 pm',
  }).monthlyRecurringCents, 34700);
  assert.equal(price('vpbx', {
    ...newNumber,
    plan_selection: 'Premium Plan (21 Exts @ R65/ea)',
    extensionQty: '21',
    minuteBundle: '250 minutes - R99 pm',
  }).dueNowCents, 151300);
  assert.equal(price('landline-numbers', {
    ...newNumber,
    minuteBundle: '250 minutes',
  }).monthlyRecurringCents, 14800);
  assert.equal(price('number-porting', {
    number_setup_type: 'port',
    ported_numbers: '0105550123\n0115550124\n0125550125',
    line_rental_frequency: 'yearly',
    minute_bundle: '250 minutes - R99 per month',
  }).dueNowCents, 114600);
  assert.equal(price('mobicontact', {
    ...newNumber,
    seats: '1',
    line_rental_frequency: 'monthly',
    minute_bundle: '250 minutes - R99 per month',
  }).monthlyRecurringCents, 42300);
  assert.equal(price('sip-trunks', {
    ...newNumber,
    plan_selection: 'Monthly Plan (R99)',
    minuteBundle: '250 Minutes - R99 pm',
  }).monthlyRecurringCents, 19800);
  assert.equal(price('telkom-one', {
    ...newNumber,
    plan_selection: 'Telkom One Starter (R349.00/month)',
  }).dueNowCents, 44800);
  assert.equal(price('mtn-data-sim', {
    plan_selection: 'MTN 10GB (R149/month)',
    order_type: 'New SIM Card',
  }).dueNowCents, 24800);
});

test('server replaces a client-altered total with its calculated order price', () => {
  const result = orderEmailInput({
    formKey: 'landline-numbers',
    fields: {
      name: 'Customer Example',
      email: 'customer@example.test',
      contactNumber: '0105550100',
      whatsappNumber: '0836000152',
      ...newNumber,
      minuteBundle: '250 minutes',
      total_due_now: 'R1.00',
      monthly_recurring: 'R1.00',
    },
  });
  assert.ok(result);
  assert.equal(result.fields.total_due_now, 'R148.00');
  assert.equal(result.fields.monthly_recurring, 'R148.00');
});

test('server rejects a product selection with no maintained server price', () => {
  assert.equal(calculateAuthoritativeOrderPrice('mtn-fixed-lte' as never, {
    plan_selection: 'MTN Fixed LTE 100 GB',
  }), null);
  assert.equal(calculateAuthoritativeOrderPrice('mtn-data-sim', {
    plan_selection: 'MTN 10GB (R1/month)',
  })?.monthlyRecurringCents, 14900);
});
