import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  defaultWebsiteEmailTemplate,
  getWebsiteEmailFormKey,
  renderWebsiteEmailTemplate,
  websiteEmailSampleFields,
} from '../websiteEmailTemplates';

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
