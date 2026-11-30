import assert from 'node:assert/strict';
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
import { buildOrderEmailVariables } from '../server/email';

test('every default customer order email includes the requested contact footer', () => {
  for (const form of orderEmailCatalog) {
    const template = defaultOrderEmailTemplate(form.key, 'customer');
    assert.ok(template.htmlBody.includes('admin@iptone.co.za'), form.key);
    assert.ok(template.htmlBody.includes('0735491101'), form.key);
    assert.ok(template.htmlBody.includes('0836000152'), form.key);
    assert.ok(template.htmlBody.includes('reply to this email'), form.key);
    assert.ok(template.htmlBody.includes('We still require some additional information from you:'), form.key);
    assert.ok(template.htmlBody.includes('Physical Address:'), form.key);
    assert.ok(template.htmlBody.includes('ID Number/Passport Number:'), form.key);
    assert.ok(template.htmlBody.includes('Email Address:'), form.key);
    assert.ok(template.htmlBody.includes('Phone Number:'), form.key);
    assert.ok(template.htmlBody.includes('Please reply to this email with the above information.'), form.key);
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
  const priorSavedTemplate = defaultOrderEmailTemplate('vitalpbx', 'customer').htmlBody
    .replace(customerOrderEmailFooter, oldFooter);

  const updated = ensureCustomerOrderEmailFooter(priorSavedTemplate);
  const repeated = ensureCustomerOrderEmailFooter(updated);

  assert.ok(updated.includes('admin@iptone.co.za'));
  assert.ok(updated.includes('0735491101'));
  assert.ok(updated.includes('0836000152'));
  assert.ok(updated.includes('Please reply to this email with the above information.'));
  assert.ok(!updated.includes('IPT One Telecoms ·'));
  assert.equal((repeated.match(/data-iptone-customer-footer="true"/g) || []).length, 1);
});

test('sales email defaults keep their existing site footer', () => {
  const template = defaultOrderEmailTemplate('vitalpbx', 'sales');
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
    assert.ok(summary.includes('Monthly recurring fees'), form.key);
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
  assert.equal(sample.number_count, '2');
  assert.equal(sample.porting_fee, 'R400.00');
  assert.equal(sample.number_rental, 'Yearly line rental: R199.00 × 2 numbers = R398.00 per year');
  assert.equal(sample.minute_bundle, '250 minutes - R99.00 per month (once per order)');
  assert.equal(sample.total_due_now, 'R897.00');
  assert.equal(sample.monthly_recurring, 'R99.00');
  const summary = buildCustomerOrderEmailSummary(sample);
  assert.ok(summary.includes('Numbers to port'));
  assert.ok(summary.includes('Line rental'));
  assert.ok(summary.includes('R897.00'));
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
