import assert from 'node:assert/strict';
import test from 'node:test';
import {
  customerOrderEmailFooter,
  defaultOrderEmailTemplate,
  ensureCustomerOrderEmailFooter,
  orderEmailCatalog,
} from '../orderEmailCatalog';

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
