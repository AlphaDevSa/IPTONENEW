import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import CustomerApplicationPage from '../CustomerApplicationPage';

test('admin preview renders the real application form with sample data and no submit action', () => {
  const markup = renderToStaticMarkup(React.createElement(CustomerApplicationPage, { preview: true }));

  assert.match(markup, /Complete your service application/);
  assert.match(markup, /name="applicantType"/);
  assert.match(markup, /name="companyName"/);
  assert.match(markup, /name="companyRegistrationNumber"/);
  assert.match(markup, /name="whatsappNumber"/);
  assert.match(markup, /name="addressLine1"/);
  assert.match(markup, /name="addressLine2"/);
  assert.match(markup, /name="idNumber"/);
  const termsCheckbox = markup.match(/<input[^>]*name="termsAccepted"[^>]*>/)?.[0] || '';
  assert.match(termsCheckbox, /\srequired(?:\s|=|>)/);
  assert.match(termsCheckbox, /\sdisabled(?:\s|=|>)/);
  assert.match(markup, /href="https:\/\/iptone\.co\.za\/terms-and-conditions"/);
  assert.match(markup, /Terms and Conditions/);
  assert.match(markup, /<input(?=[^>]*name="proofOfAddress")(?=[^>]*disabled)[^>]*>/);
  assert.match(markup, /<input(?=[^>]*name="idDocument")(?=[^>]*disabled)[^>]*>/);
  assert.match(markup, /<input(?=[^>]*name="companyRegistration")(?=[^>]*disabled)[^>]*>/);
  const registrationNumber = markup.match(/<input[^>]*name="companyRegistrationNumber"[^>]*>/)?.[0] || '';
  const registrationDocument = markup.match(/<input[^>]*name="companyRegistration"[^>]*>/)?.[0] || '';
  const addressLine2 = markup.match(/<input[^>]*name="addressLine2"[^>]*>/)?.[0] || '';
  assert.match(registrationNumber, /\srequired(?:\s|=|>)/);
  assert.match(registrationDocument, /\srequired(?:\s|=|>)/);
  assert.match(addressLine2, /\srequired(?:\s|=|>)/);
  assert.match(markup, /Preview only — submission disabled/);
  assert.match(markup, /type="button"[^>]*disabled/);
});
