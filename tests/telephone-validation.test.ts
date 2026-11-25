import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getTelephoneValidationError, isValidTenDigitTelephone } from '../telephoneValidation';

test('accepts exactly 10 digits with common local formatting', () => {
  for (const value of ['0821234567', '010 555 0123', '010-555-0123', '(010) 555 0123', '010.555.0123']) {
    assert.equal(isValidTenDigitTelephone(value), true, value);
    assert.equal(getTelephoneValidationError(value), undefined, value);
  }
});

test('rejects missing, short, long, international, and non-numeric phone values', () => {
  for (const value of ['', '010555012', '01055501234', '+27 82 123 4567', '082ABC4567']) {
    assert.equal(isValidTenDigitTelephone(value), false, value);
    assert.match(getTelephoneValidationError(value) || '', /required|exactly 10 digits/i, value);
  }
});
