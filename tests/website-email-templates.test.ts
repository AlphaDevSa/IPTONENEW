import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  defaultWebsiteEmailTemplate,
  ensureWebsiteCustomerEmailBranding,
  getWebsiteEmailFormKey,
  renderWebsiteEmailTemplate,
  websiteEmailSampleFields,
} from '../websiteEmailTemplates';
import { customerOrderEmailFooter } from '../orderEmailCatalog';

test('website submissions are classified into editable template groups', () => {
  assert.equal(getWebsiteEmailFormKey({ _subject: 'New General Coverage Check: 12 Road' }, '/'), 'coverage-check');
  assert.equal(getWebsiteEmailFormKey({ _subject: 'New Website Inquiry: Fibre' }, '/'), 'contact');
  assert.equal(getWebsiteEmailFormKey({ _subject: 'New Referral from Alex' }, '/contact'), 'contact');
  assert.equal(getWebsiteEmailFormKey({ _subject: 'New Service Inquiry: Hosted PBX' }, '/services/hosted-pbx'), 'service-inquiry');
  assert.equal(getWebsiteEmailFormKey({ _subject: 'New Wholesale Partner Application: Example' }, '/partners/wholesale'), 'wholesale-inquiry');
  assert.equal(getWebsiteEmailFormKey({ _subject: 'New Website request' }, '/unknown-form'), 'other');
});

test('sales templates render submission details while escaping values and omitting secrets', () => {
  const fields = {
    name: '<script>alert(1)</script>',
    email: 'alex@example.test',
    city: 'Pretoria',
    privacy: 'accepted',
    password: 'must-not-appear',
    _subject: 'New Coverage Check: Pretoria',
  };
  const rendered = renderWebsiteEmailTemplate(
    {
      subject: 'New {{form_label}}: {{submission_subject}}',
      htmlBody: '<p>{{customer_name}} — {{city}}</p>{{fields_html}}',
    },
    fields,
    '/',
    'coverage-check',
    'sales',
  );

  assert.equal(rendered.subject, 'New Coverage check: New Coverage Check: Pretoria');
  assert.match(rendered.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(rendered.html, /Pretoria/);
  assert.match(rendered.html, /accepted/);
  assert.doesNotMatch(rendered.html, /<script>|must-not-appear/);
});

test('customer templates omit privacy fields and have useful category-specific defaults', () => {
  const formKey = 'service-inquiry';
  const fields = {
    ...websiteEmailSampleFields[formKey],
    privacy: 'accepted',
    _subject: 'New Service Inquiry: Hosted PBX',
  };
  const template = defaultWebsiteEmailTemplate(formKey, 'customer');
  const rendered = renderWebsiteEmailTemplate(template, fields, '/services/hosted-pbx', formKey, 'customer');

  assert.match(rendered.subject, /service enquiry about Hosted PBX/);
  assert.match(rendered.html, /We received your request/);
  assert.doesNotMatch(rendered.html, /accepted/);
});

test('customer website templates include the IPT One logo and Order Emails contact footer', () => {
  for (const form of Object.keys(websiteEmailSampleFields) as (keyof typeof websiteEmailSampleFields)[]) {
    const template = defaultWebsiteEmailTemplate(form, 'customer');
    const rendered = renderWebsiteEmailTemplate(template, websiteEmailSampleFields[form], `/${form}`, form, 'customer');
    assert.match(rendered.html, /https:\/\/iptone\.co\.za\/images\/Logo2\.png/);
    assert.match(rendered.html, /info@iptone\.co\.za/);
    assert.match(rendered.html, /0735491101/);
    assert.match(rendered.html, /0836000152/);
    assert.doesNotMatch(rendered.html, /admin@iptone\.co\.za/);
    assert.match(rendered.text, /info@iptone\.co\.za/);
    assert.doesNotMatch(rendered.html, /We still require some additional information from you/);
    assert.doesNotMatch(rendered.html, /Physical Address:/);
    assert.doesNotMatch(rendered.html, /ID Number\/Passport Number:/);
    assert.doesNotMatch(rendered.html, /Please reply to this email with the above information/);
  }
});

test('saved customer bodies are branded consistently and only have one footer and logo', () => {
  const existingBody = '<!doctype html><html><body><main><h1>Custom reply</h1><p>{{customer_name}}</p></main></body></html>';
  const first = ensureWebsiteCustomerEmailBranding(existingBody);
  const repeated = ensureWebsiteCustomerEmailBranding(first);
  assert.match(repeated, /data-iptone-customer-logo="true"/);
  assert.match(repeated, /data-iptone-customer-footer="true"/);
  assert.match(repeated, /mailto:info@iptone\.co\.za/);
  assert.doesNotMatch(repeated, /admin@iptone\.co\.za/);
  assert.equal((repeated.match(/data-iptone-customer-footer="true"/g) || []).length, 1);
  assert.equal((repeated.match(/data-iptone-customer-logo="true"/g) || []).length, 1);
});

test('legacy Website Email footers lose the order-only information request but keep contact links', () => {
  const legacy = ensureWebsiteCustomerEmailBranding(`<html><body>${customerOrderEmailFooter}</body></html>`);
  assert.doesNotMatch(legacy, /We still require some additional information from you/);
  assert.doesNotMatch(legacy, /Physical Address:/);
  assert.doesNotMatch(legacy, /ID Number\/Passport Number:/);
  assert.doesNotMatch(legacy, /Email Address:/);
  assert.doesNotMatch(legacy, /Phone Number:/);
  assert.doesNotMatch(legacy, /Please reply to this email with the above information/);
  assert.match(legacy, /info@iptone\.co\.za/);
  assert.match(legacy, /https:\/\/wa\.me\/27735491101/);
  assert.match(legacy, /https:\/\/wa\.me\/27836000152/);
});
