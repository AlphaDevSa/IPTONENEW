import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateNumberPortingFee,
  getNumberPortingRate,
} from '../numberPortingPricing';
import { orderEmailInput } from '../server/email';

test('number porting uses the lower whole-order rate at three numbers', () => {
  assert.equal(calculateNumberPortingFee(1), 200);
  assert.equal(calculateNumberPortingFee(2), 400);
  assert.equal(calculateNumberPortingFee(3), 450);
  assert.equal(calculateNumberPortingFee(4), 600);
  assert.equal(getNumberPortingRate(2), 200);
  assert.equal(getNumberPortingRate(3), 150);
  assert.equal(calculateNumberPortingFee(0), 0);
});

test('server corrects submitted porting charges and due-now totals', () => {
  const result = orderEmailInput({
    formKey: 'bicom-pbx',
    fields: {
      name: 'Test Order',
      email: 'test@example.test',
      phone: '0105550100',
      whatsapp_number: '0836000152',
      number_setup_type: 'port',
      area_code: '',
      ported_numbers: '0105550123\n0115550124\n0125550125',
      total_due_now: 'R1,000.00',
      porting_fee: 'R0.00',
    },
  });

  assert.ok(result);
  assert.equal(result.fields.number_count, '3');
  assert.equal(result.fields.porting_fee, 'R450.00');
  assert.equal(result.fields.total_due_now, 'R1,450.00');
});

test('server preserves a correctly discounted fee already included by the client', () => {
  const result = orderEmailInput({
    formKey: 'bicom-pbx',
    fields: {
      name: 'Test Order',
      email: 'test@example.test',
      phone: '0105550100',
      whatsapp_number: '0836000152',
      number_setup_type: 'port',
      area_code: '',
      ported_numbers: '0105550123\n0115550124\n0125550125',
      total_due_now: 'R1,450.00',
      porting_fee: 'R450.00',
    },
  });

  assert.ok(result);
  assert.equal(result.fields.porting_fee, 'R450.00');
  assert.equal(result.fields.total_due_now, 'R1,450.00');
});

test('server recomputes a three-number port order with yearly rental', () => {
  const result = orderEmailInput({
    formKey: 'number-porting',
    fields: {
      name: 'Test Order',
      company: 'Example Company',
      email: 'test@example.test',
      contactNumber: '0105550100',
      whatsapp_number: '0836000152',
      number_setup_type: 'port',
      area_code: '',
      ported_numbers: '0105550123\n0115550124\n0125550125',
      number_count: '3',
      line_rental_frequency: 'yearly',
      minute_bundle: '250 minutes - R99 per month',
    },
  });

  assert.ok(result);
  assert.equal(result.fields.porting_fee, 'R450.00');
  assert.equal(result.fields.once_off_fee, 'R450.00');
  assert.equal(result.fields.number_rental, 'Yearly line rental: R199.00 × 3 numbers = R597.00 per year');
  assert.equal(result.fields.total_due_now, 'R1,146.00');
  assert.equal(result.fields.monthly_recurring, 'R99.00');
});

test('server accepts the new 100-minute R49 bundle for number porting', () => {
  const result = orderEmailInput({
    formKey: 'number-porting',
    fields: {
      name: 'Test Order',
      company: 'Example Company',
      email: 'test@example.test',
      contactNumber: '0105550100',
      whatsapp_number: '0836000152',
      number_setup_type: 'port',
      area_code: '',
      ported_numbers: '0105550123',
      number_count: '1',
      line_rental_frequency: 'monthly',
      minute_bundle: '100 minutes - R49 per month',
    },
  });

  assert.ok(result);
  assert.equal(result.fields.porting_fee, 'R200.00');
  assert.equal(result.fields.total_due_now, 'R298.00');
  assert.equal(result.fields.monthly_recurring, 'R98.00');
});
