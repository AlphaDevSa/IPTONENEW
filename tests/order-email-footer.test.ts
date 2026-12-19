import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import type { Pool } from 'pg';
import test from 'node:test';
import {
  buildCustomerOrderEmailSummary,
  customerOrderEmailFooter,
  defaultOrderEmailTemplate,
  ensureCustomerOrderEmailFooter,
  ensureCustomerOrderEmailSummary,
  orderEmailCatalog,
  orderEmailSampleFields,
} from '../orderEmailCatalog';
import { buildOrderEmailVariables, createOrderEmailRouter } from '../server/email';
import { createSmtpTransporter } from '../server/smtpSettings';

test('every default customer order email has the contact footer without the outdated details request', () => {
  for (const form of orderEmailCatalog) {
    const template = defaultOrderEmailTemplate(form.key, 'customer');
    assert.ok(template.htmlBody.includes('admin@iptone.co.za'), form.key);
    assert.ok(template.htmlBody.includes('0735491101'), form.key);
    assert.ok(template.htmlBody.includes('0836000152'), form.key);
    assert.ok(template.htmlBody.includes('If you have questions, reply to this email'), form.key);
    assert.doesNotMatch(template.htmlBody, /We still require some additional information from you:/, form.key);
    assert.doesNotMatch(template.htmlBody, /Physical Address:/, form.key);
    assert.doesNotMatch(template.htmlBody, /ID Number\/Passport Number:/, form.key);
    assert.doesNotMatch(template.htmlBody, /Please reply to this email with the above information\./, form.key);
    assert.ok(template.htmlBody.includes('align="center"'), form.key);
    assert.ok(template.htmlBody.includes('href="https://wa.me/27735491101"'), form.key);
    assert.ok(template.htmlBody.includes('href="https://wa.me/27836000152"'), form.key);
    assert.ok(template.htmlBody.includes('WhatsApp 0735491101'), form.key);
    assert.ok(template.htmlBody.includes('WhatsApp 0836000152'), form.key);
    assert.ok(template.htmlBody.includes('background:#25D366'), form.key);
  }
});

test('saved customer templates replace the previous footer without duplicating it', () => {
  const oldFooter = '<tr><td style="padding:16px 28px;background:#f8fafc;color:#64748b;font-size:12px">IPT One Telecoms · <a href="https://iptone.co.za" style="color:#2052d5">iptone.co.za</a></td></tr>';
  const priorSavedTemplate = defaultOrderEmailTemplate('vodia-pbx', 'customer').htmlBody
    .replace(customerOrderEmailFooter, oldFooter);

  const updated = ensureCustomerOrderEmailFooter(priorSavedTemplate);
  const repeated = ensureCustomerOrderEmailFooter(updated);

  assert.ok(updated.includes('admin@iptone.co.za'));
  assert.ok(updated.includes('0735491101'));
  assert.ok(updated.includes('0836000152'));
  assert.doesNotMatch(updated, /We still require some additional information from you:/);
  assert.doesNotMatch(updated, /Physical Address:/);
  assert.doesNotMatch(updated, /ID Number\/Passport Number:/);
  assert.doesNotMatch(updated, /Please reply to this email with the above information\./);
  assert.ok(!updated.includes('IPT One Telecoms ·'));
  assert.equal((repeated.match(/data-iptone-customer-footer="true"/g) || []).length, 1);
});

test('saved customer templates discard the outdated details request even outside the footer marker', () => {
  const outdatedRequest = `<p>We still require some additional information from you:</p>
    <p>Physical Address:</p><p>ID Number/Passport Number:</p><p>Email Address:</p>
    <p>Phone Number:</p><p>Please reply to this email with the above information.</p>`;
  const updated = ensureCustomerOrderEmailFooter(`<html><body><main>${outdatedRequest}</main>${customerOrderEmailFooter}</body></html>`);

  assert.doesNotMatch(updated, /We still require some additional information from you:/);
  assert.doesNotMatch(updated, /Physical Address:/);
  assert.doesNotMatch(updated, /ID Number\/Passport Number:/);
  assert.match(updated, /admin@iptone\.co\.za/);
  assert.match(updated, /0735491101/);
});

test('sales email defaults keep their existing site footer', () => {
  const template = defaultOrderEmailTemplate('vodia-pbx', 'sales');
  assert.ok(template.htmlBody.includes('IPT One Telecoms ·'));
  assert.ok(!template.htmlBody.includes('0735491101'));
});

test('every default customer email includes an order summary placeholder', () => {
  for (const form of orderEmailCatalog) {
    const template = defaultOrderEmailTemplate(form.key, 'customer');
    assert.ok(template.htmlBody.includes('{{order_summary_html}}'), form.key);
    const summary = buildCustomerOrderEmailSummary(orderEmailSampleFields[form.key]);
    assert.ok(summary.includes('Once-off fees'), form.key);
    assert.ok(summary.includes('Amount due now'), form.key);
    assert.ok(summary.includes('Monthly recurring amount'), form.key);
    assert.ok(!summary.includes('To be confirmed'), form.key);
  }
});

test('existing saved customer templates receive a summary before their footer', () => {
  const savedTemplate = '<html><body><p>Custom confirmation</p><table><tr><td data-iptone-customer-footer="true">Footer</td></tr></table></body></html>';
  const summary = buildCustomerOrderEmailSummary({
    total_due_now: 'R248.00',
    monthly_recurring: 'R248.00',
    areaCode: '021',
    minuteBundle: '500 minutes',
  });
  const updated = ensureCustomerOrderEmailSummary(savedTemplate, summary);
  const repeated = ensureCustomerOrderEmailSummary(updated, summary);

  assert.ok(updated.indexOf('Order cost summary') < updated.indexOf('data-iptone-customer-footer'));
  assert.ok(updated.includes('Area code'));
  assert.ok(updated.includes('Minute bundle'));
  assert.equal((repeated.match(/data-iptone-order-summary="true"/g) || []).length, 1);
});

test('saved sales templates without the fields placeholder still include submitted order details', async () => {
  const originalEnv = {
    smtpUrl: process.env.SMTP_URL,
    smtpFrom: process.env.SMTP_FROM,
    salesEmail: process.env.ORDER_SALES_EMAIL,
  };
  process.env.SMTP_URL = 'smtp://test-user:test-password@mail.example.test:587';
  process.env.SMTP_FROM = 'orders@example.test';
  process.env.ORDER_SALES_EMAIL = 'sales@example.test';

  const sent: Array<{ to: string; html: string }> = [];
  const pool = {
    query: async (sql: string, values?: unknown[]) => {
      if (sql.includes('SELECT subject, html_body, updated_at FROM order_email_templates')) {
        return values?.[1] === 'sales'
          ? { rows: [{ subject: 'Custom sales email', html_body: '<html><body><p>Custom sales notice.</p></body></html>' }], rowCount: 1 }
          : { rows: [], rowCount: 0 };
      }
      return { rows: sql.includes('INSERT INTO form_submissions') ? [{ id: 3 }] : [], rowCount: 1 };
    },
  } as unknown as Pool;
  const createTestTransport = (() => ({
    sendMail: async (message: { to: string; html: string }) => {
      sent.push(message);
      return {};
    },
    close: () => undefined,
  })) as unknown as typeof createSmtpTransporter;

  const app = express();
  app.use(express.json());
  app.use('/api/order-emails', createOrderEmailRouter(pool, createTestTransport, async () => true, async () => true));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/order-emails/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        formKey: 'landline-numbers',
        fields: {
          name: 'Alex Example',
          email: 'customer@example.test',
          contactNumber: '0105550100',
          whatsapp_number: '0836000152',
          number_setup_type: 'new',
          number_setup: 'New number',
          area_code: '021',
          numberRental: 'Monthly Line Rental - R49 Per Month',
          minuteBundle: '250 minutes',
        },
        whatsappVerificationToken: 'a'.repeat(43),
      }),
    });

    assert.equal(response.status, 200);
    const salesEmail = sent.find(({ to }) => to === 'sales@example.test');
    assert.ok(salesEmail);
    assert.ok(salesEmail.html.includes('Custom sales notice.'));
    assert.ok(salesEmail.html.includes('data-iptone-submitted-order-details="true"'));
    assert.ok(salesEmail.html.includes('Number Setup'));
    assert.ok(salesEmail.html.includes('New number'));
    assert.ok(salesEmail.html.includes('WhatsApp Number'));
    assert.ok(salesEmail.html.includes('0836000152'));
    assert.ok(salesEmail.html.includes('Area Code'));
    assert.ok(salesEmail.html.includes('021'));
  } finally {
    server.close();
    await once(server, 'close');
    if (originalEnv.smtpUrl === undefined) delete process.env.SMTP_URL;
    else process.env.SMTP_URL = originalEnv.smtpUrl;
    if (originalEnv.smtpFrom === undefined) delete process.env.SMTP_FROM;
    else process.env.SMTP_FROM = originalEnv.smtpFrom;
    if (originalEnv.salesEmail === undefined) delete process.env.ORDER_SALES_EMAIL;
    else process.env.ORDER_SALES_EMAIL = originalEnv.salesEmail;
  }
});

test('mobile CLI email sample uses a real selected mobile range', () => {
  const sample = orderEmailSampleFields['mobile-cli'];
  assert.equal(sample.cli_range, 'Vodacom - 082 / 076');
  assert.ok(!sample.cli_range.includes('012 range'));
  assert.ok(buildCustomerOrderEmailSummary(sample).includes('Vodacom - 082 / 076'));
});

test('number porting order email is available with multi-number sample pricing', () => {
  const form = orderEmailCatalog.find((entry) => entry.key === 'number-porting');
  assert.equal(form?.label, 'Number Porting order');

  const sample = orderEmailSampleFields['number-porting'];
  assert.equal(sample.number_count, '3');
  assert.equal(sample.porting_fee, 'R450.00');
  assert.equal(sample.number_rental, 'Yearly line rental: R199.00 × 3 numbers = R597.00 per year');
  assert.equal(sample.minute_bundle, '250 minutes - R99.00 per month (once per order)');
  assert.equal(sample.total_due_now, 'R1,146.00');
  assert.equal(sample.monthly_recurring, 'R99.00');
  const summary = buildCustomerOrderEmailSummary(sample);
  assert.ok(summary.includes('Numbers to port'));
  assert.ok(summary.includes('Porting fee'));
  assert.ok(summary.includes('Line rental'));
  assert.ok(summary.includes('R1,146.00'));
});

test('new-number setup reaches sales and customer emails with the selected area code', () => {
  const fields = {
    name: 'Alex Example',
    email: 'alex@example.com',
    number_setup_type: 'new',
    number_setup: 'New number',
    phone_choice: 'New South African number, area code 021',
    area_code: '021',
    total_due_now: 'R248.00',
    monthly_recurring: 'R248.00',
  };
  const sales = buildOrderEmailVariables('Landline numbers order', fields, 'New order');
  const customer = buildCustomerOrderEmailSummary(fields);
  const salesTemplate = defaultOrderEmailTemplate('landline-numbers', 'sales').htmlBody;

  assert.ok(salesTemplate.includes('{{fields_html}}'));
  assert.match(sales.fields_html, /Number Setup[\s\S]*?New number/);
  assert.match(sales.fields_html, /Area Code[\s\S]*?021/);
  assert.match(customer, /Number setup[\s\S]*?New number/);
  assert.match(customer, /Area code[\s\S]*?021/);
});

test('multi-number port setup appears in both emails and escapes submitted text', () => {
  const validPortFields = {
    number_setup_type: 'port',
    number_setup: 'Port existing number(s)',
    phone_choice: 'Port existing number(s)',
    ported_numbers: '010 555 0123\n011 555 0124',
    number_count: '2',
    total_due_now: 'R897.00',
    monthly_recurring: 'R99.00',
  };
  const sales = buildOrderEmailVariables('Number Porting order', validPortFields, 'New order');
  const customer = buildCustomerOrderEmailSummary(validPortFields);
  for (const summary of [sales.fields_html, customer]) {
    assert.ok(summary.includes('Port existing number(s)'));
    assert.ok(summary.includes('010 555 0123'));
    assert.ok(summary.includes('011 555 0124'));
    assert.match(summary, /white-space:pre-wrap/);
  }

  const unsafeNumberText = '<img src=x onerror=alert(1)>';
  const unsafeFields = { ...validPortFields, ported_numbers: unsafeNumberText };
  const unsafeSales = buildOrderEmailVariables('Number Porting order', unsafeFields, 'New order');
  const unsafeCustomer = buildCustomerOrderEmailSummary(unsafeFields);
  for (const summary of [unsafeSales.fields_html, unsafeCustomer]) {
    assert.ok(summary.includes('&lt;img src=x onerror=alert(1)&gt;'));
    assert.ok(!summary.includes(unsafeNumberText));
  }
});

test('order endpoint delivers validated new-number details to sales and customer emails', async () => {
  const originalEnv = {
    smtpUrl: process.env.SMTP_URL,
    smtpFrom: process.env.SMTP_FROM,
    salesEmail: process.env.ORDER_SALES_EMAIL,
  };
  process.env.SMTP_URL = 'smtp://test-user:test-password@mail.example.test:587';
  process.env.SMTP_FROM = 'orders@example.test';
  process.env.ORDER_SALES_EMAIL = 'sales@example.test';

  const sent: Array<{ to: string; html: string }> = [];
  const pool = {
    query: async (sql: string) => ({
      rows: sql.includes('INSERT INTO form_submissions') ? [{ id: 1 }] : [],
      rowCount: 1,
    }),
  } as unknown as Pool;
  const createTestTransport = (() => ({
    sendMail: async (message: { to: string; html: string }) => {
      sent.push(message);
      return {};
    },
    close: () => undefined,
  })) as unknown as typeof createSmtpTransporter;

  const app = express();
  app.use(express.json());
  app.use('/api/order-emails', createOrderEmailRouter(pool, createTestTransport, async () => true, async () => true));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/order-emails/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        formKey: 'landline-numbers',
        fields: {
          name: '<img src=x onerror=alert(1)>',
          email: 'customer@example.test',
          contactNumber: '0105550100',
          whatsapp_number: '0836000152',
          number_setup_type: 'new',
          area_code: '021',
          numberRental: 'Monthly Line Rental - R49 Per Month',
          minuteBundle: '250 minutes',
        },
        whatsappVerificationToken: 'a'.repeat(43),
      }),
    });

    assert.equal(response.status, 200);
    const result = await response.json() as { sent: boolean; salesSent: boolean; customerSent: boolean; applicationReference: string; applicationPath: string };
    assert.equal(result.sent, true);
    assert.equal(result.salesSent, true);
    assert.equal(result.customerSent, true);
    assert.match(result.applicationReference, /^IPT-\d{4}-000001$/);
    assert.match(result.applicationPath, /^\/customer-application#token=[A-Za-z0-9_-]{43}$/);
    assert.equal(sent.length, 2);
    for (const message of sent) {
      assert.ok(message.html.includes('New number'));
      assert.ok(message.html.includes('021'));
      assert.ok(message.html.includes('&lt;img src=x onerror=alert(1)&gt;'));
      assert.ok(!message.html.includes('<img src=x onerror=alert(1)>'));
    }
    assert.ok(sent.some(({ to }) => to === 'sales@example.test'));
    assert.ok(sent.some(({ to }) => to === 'customer@example.test'));
    const customerEmail = sent.find(({ to }) => to === 'customer@example.test');
    assert.ok(customerEmail?.html.includes(result.applicationReference));
    assert.ok(customerEmail?.html.includes('Complete your service application'));
    assert.ok(customerEmail?.html.includes('This private link expires after 3 business days.'));
    assert.ok(customerEmail?.html.includes('Open one-time application'));
    assert.ok(customerEmail?.html.includes(`https://iptone.co.za${result.applicationPath}`));
    assert.doesNotMatch(customerEmail?.html || '', /We still require some additional information from you:/);
    assert.doesNotMatch(customerEmail?.html || '', /Physical Address:/);
    assert.ok(
      (customerEmail?.html.indexOf('Complete your service application') ?? -1)
      < (customerEmail?.html.indexOf('If you have questions, reply to this email') ?? -1),
      'the application section should appear before the contact footer',
    );
    const salesEmail = sent.find(({ to }) => to === 'sales@example.test');
    assert.ok(salesEmail?.html.includes(result.applicationReference));
    assert.ok(!salesEmail?.html.includes('customer-application#token='));
  } finally {
    server.close();
    await once(server, 'close');
    if (originalEnv.smtpUrl === undefined) delete process.env.SMTP_URL;
    else process.env.SMTP_URL = originalEnv.smtpUrl;
    if (originalEnv.smtpFrom === undefined) delete process.env.SMTP_FROM;
    else process.env.SMTP_FROM = originalEnv.smtpFrom;
    if (originalEnv.salesEmail === undefined) delete process.env.ORDER_SALES_EMAIL;
    else process.env.ORDER_SALES_EMAIL = originalEnv.salesEmail;
  }
});

test('order endpoint delivers validated multi-number port details to both email recipients', async () => {
  const originalEnv = {
    smtpUrl: process.env.SMTP_URL,
    smtpFrom: process.env.SMTP_FROM,
    salesEmail: process.env.ORDER_SALES_EMAIL,
  };
  process.env.SMTP_URL = 'smtp://test-user:test-password@mail.example.test:587';
  process.env.SMTP_FROM = 'orders@example.test';
  process.env.ORDER_SALES_EMAIL = 'sales@example.test';

  const sent: Array<{ to: string; html: string }> = [];
  const pool = {
    query: async (sql: string) => ({
      rows: sql.includes('INSERT INTO form_submissions') ? [{ id: 2 }] : [],
      rowCount: 1,
    }),
  } as unknown as Pool;
  const createTestTransport = (() => ({
    sendMail: async (message: { to: string; html: string }) => {
      sent.push(message);
      return {};
    },
    close: () => undefined,
  })) as unknown as typeof createSmtpTransporter;

  const app = express();
  app.use(express.json());
  app.use('/api/order-emails', createOrderEmailRouter(pool, createTestTransport, async () => true, async () => true));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/order-emails/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        formKey: 'number-porting',
        fields: {
          name: '<img src=x onerror=alert(1)>',
          email: 'customer@example.test',
          contactNumber: '0105550100',
          whatsapp_number: '0836000152',
          number_setup_type: 'port',
          ported_numbers: '010 555 0123\n011 555 0124',
          number_count: '2',
          line_rental_frequency: 'yearly',
          minute_bundle: '250 minutes',
        },
        whatsappVerificationToken: 'a'.repeat(43),
      }),
    });

    assert.equal(response.status, 200);
    const result = await response.json() as { sent: boolean; salesSent: boolean; customerSent: boolean; applicationReference: string; applicationPath: string };
    assert.equal(result.sent, true);
    assert.equal(result.salesSent, true);
    assert.equal(result.customerSent, true);
    assert.match(result.applicationReference, /^IPT-\d{4}-\d+$/);
    assert.match(result.applicationPath, /^\/customer-application#token=[A-Za-z0-9_-]{43}$/);
    assert.equal(sent.length, 2);
    for (const message of sent) {
      assert.ok(message.html.includes('Port existing number(s)'));
      assert.ok(message.html.includes('010 555 0123'));
      assert.ok(message.html.includes('011 555 0124'));
      assert.ok(message.html.includes('&lt;img src=x onerror=alert(1)&gt;'));
      assert.ok(!message.html.includes('<img src=x onerror=alert(1)>'));
    }
    assert.ok(sent.some(({ to }) => to === 'sales@example.test'));
    assert.ok(sent.some(({ to }) => to === 'customer@example.test'));
  } finally {
    server.close();
    await once(server, 'close');
    if (originalEnv.smtpUrl === undefined) delete process.env.SMTP_URL;
    else process.env.SMTP_URL = originalEnv.smtpUrl;
    if (originalEnv.smtpFrom === undefined) delete process.env.SMTP_FROM;
    else process.env.SMTP_FROM = originalEnv.smtpFrom;
    if (originalEnv.salesEmail === undefined) delete process.env.ORDER_SALES_EMAIL;
    else process.env.ORDER_SALES_EMAIL = originalEnv.salesEmail;
  }
});

test('MobiContact orders have an admin email template key and a complete pricing example', () => {
  const form = orderEmailCatalog.find((entry) => entry.key === 'mobicontact');
  assert.equal(form?.label, 'MobiContact order');

  const sample = orderEmailSampleFields.mobicontact;
  assert.equal(sample.seats, '10');
  assert.equal(sample.number_rental, 'Monthly line rental - R49 per number per month');
  assert.equal(sample.minute_bundle, '500 minutes - R199 per month');
  assert.equal(sample.monthly_recurring, 'R2,998.00');
  const summary = buildCustomerOrderEmailSummary(sample);
  assert.ok(summary.includes('R2,998.00'));
  assert.ok(summary.includes('Area code'));
  assert.ok(summary.includes('Line rental'));
  assert.ok(summary.includes('Seats / users'));
  assert.ok(summary.includes('Number setup'));
});

test('customer email summaries include the monthly price for a selected minute bundle', () => {
  const fromNameOnly = buildCustomerOrderEmailSummary({ minuteBundle: '500 minutes' });
  const fromPricedOption = buildCustomerOrderEmailSummary({ minute_bundle: '500 minutes - R199 pm' });

  assert.ok(fromNameOnly.includes('Monthly minute bundle price'));
  assert.ok(fromNameOnly.includes('R199'));
  assert.ok(fromPricedOption.includes('Monthly minute bundle price'));
  assert.ok(fromPricedOption.includes('R199'));
});

test('customer email summary appears after submitted details, including in saved templates', () => {
  const template = defaultOrderEmailTemplate('landline-numbers', 'customer').htmlBody;
  assert.ok(template.indexOf('data-iptone-submitted-details') < template.indexOf('{{order_summary_html}}'));

  const savedTemplate = '<html><body>{{order_summary_html}}<h2>Your submitted details</h2><table><tr><td>Values</td></tr></table></body></html>';
  const summary = buildCustomerOrderEmailSummary({ total_due_now: 'R248.00', monthly_recurring: 'R248.00' });
  const arranged = ensureCustomerOrderEmailSummary(savedTemplate, summary);
  assert.ok(arranged.indexOf('</table>') < arranged.indexOf('data-iptone-order-summary'));
});
