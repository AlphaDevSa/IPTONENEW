import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import type { Pool } from 'pg';
import { test } from 'node:test';
import { createOrderEmailRouter, orderEmailInput } from '../server/email';
import { createFormSubmissionRouter } from '../server/formSubmissions';

test('landline order requires a valid WhatsApp number', () => {
  const input = orderEmailInput({
    formKey: 'landline-numbers',
    fields: {
      name: 'Sample Customer',
      email: 'customer@example.test',
      contactNumber: '0105550100',
      whatsappNumber: '083 600 0152',
      number_setup_type: 'new',
      area_code: '010',
      ported_numbers: '',
      numberRental: 'Monthly Line Rental - R49 Per Month',
      minuteBundle: '250 minutes',
    },
  });

  assert.ok(input);
  assert.equal(input.fields.whatsapp_number, '0836000152');

  const missing = orderEmailInput({
    formKey: 'landline-numbers',
    fields: {
      email: 'customer@example.test',
      contactNumber: '0105550100',
      number_setup_type: 'new',
      area_code: '010',
      ported_numbers: '',
    },
  });
  assert.equal(missing, null);
});

test('order-email API rejects invalid contact and ported telephone numbers before delivery', async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/order-emails', createOrderEmailRouter(
    {} as Pool,
    undefined,
    undefined,
    async () => true,
  ));
  app.use('/api/form-submissions', createFormSubmissionRouter({} as Pool));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const url = `http://127.0.0.1:${address.port}/api/order-emails/submit`;

  try {
    const invalidContact = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        formKey: 'number-porting',
        fields: { name: 'Sample Customer', email: 'customer@example.test', contactNumber: '010555010', whatsapp_number: '0105550100', ported_numbers: '010 555 0123' },
      }),
    });
    assert.equal(invalidContact.status, 400);

    const invalidPortedNumber = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        formKey: 'number-porting',
        fields: { name: 'Sample Customer', email: 'customer@example.test', contactNumber: '0105550100', whatsapp_number: '0105550100', ported_numbers: '010555012' },
      }),
    });
    assert.equal(invalidPortedNumber.status, 400);

    const missingSecondTelephone = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        formKey: 'ipt-pbx',
        fields: { name: 'Sample Customer', email: 'customer@example.test', contactNumber: '0105550100', whatsapp_number: '0105550100' },
      }),
    });
    assert.equal(missingSecondTelephone.status, 400);

    const invalidForwardedTelephone = await fetch(`${address ? `http://127.0.0.1:${address.port}` : ''}/api/form-submissions/forward`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test customer',
        email: 'customer@example.test',
        phone: '010555010',
      }),
    });
    assert.equal(invalidForwardedTelephone.status, 400);

    const missingLandlineCityTelephone = await fetch(
      `http://127.0.0.1:${address.port}/api/form-submissions/forward`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          _subject: 'Landline Number Inquiry - Polokwane',
          source_city: 'polokwane',
          name: 'Test customer',
          email: 'customer@example.test',
        }),
      },
    );
    assert.equal(missingLandlineCityTelephone.status, 400);
    assert.match((await missingLandlineCityTelephone.json()).errors.join(' '), /phone is required/i);

    const invalidLandlineCityTelephone = await fetch(
      `http://127.0.0.1:${address.port}/api/form-submissions/forward`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          _subject: 'Landline Number Inquiry - Polokwane',
          source_city: 'polokwane',
          name: 'Test customer',
          email: 'customer@example.test',
          phone: '012345678',
        }),
      },
    );
    assert.equal(invalidLandlineCityTelephone.status, 400);
    assert.match((await invalidLandlineCityTelephone.json()).errors.join(' '), /exactly 10 digits/i);

    const unavailableAreaCode = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        formKey: 'mobicontact',
        fields: {
          name: 'Sample Customer',
          email: 'customer@example.test',
          telephone: '0105550100',
          whatsapp_number: '0105550100',
          number_setup_type: 'new',
          area_code: '011',
          seats: '1',
          line_rental_frequency: 'monthly',
          minute_bundle: '250 minutes - R99 per month',
        },
      }),
    });
    assert.equal(unavailableAreaCode.status, 400);

    const validOrderWithoutVerification = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        formKey: 'landline-numbers',
        fields: {
          name: 'Test customer',
          email: 'customer@example.test',
          contactNumber: '0105550100',
          whatsapp_number: '0105550100',
          number_setup_type: 'new',
          area_code: '010',
          numberRental: 'Monthly Line Rental - R49 Per Month',
          minuteBundle: '250 minutes',
        },
      }),
    });
    assert.equal(validOrderWithoutVerification.status, 403);
    assert.equal((await validOrderWithoutVerification.json()).code, 'whatsapp_verification_required');

    const noScriptOrder = await fetch(`http://127.0.0.1:${address.port}/api/order-emails/no-script`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'email=customer%40example.test',
    });
    assert.equal(noScriptOrder.status, 405);
    const noScriptMessage = await noScriptOrder.text();
    assert.match(noScriptMessage, /JavaScript is required to submit this order/i);
    assert.match(noScriptMessage, /provide your required WhatsApp number/i);
  } finally {
    server.close();
    await once(server, 'close');
  }
});
