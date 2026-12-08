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
  assert.match(markup, /name="addressLine1"/);
  assert.match(markup, /name="idNumber"/);
  assert.match(markup, /<input(?=[^>]*name="proofOfAddress")(?=[^>]*disabled)[^>]*>/);
  assert.match(markup, /<input(?=[^>]*name="idDocument")(?=[^>]*disabled)[^>]*>/);
  assert.match(markup, /<input(?=[^>]*name="companyRegistration")(?=[^>]*disabled)[^>]*>/);
  assert.match(markup, /Preview only — submission disabled/);
  assert.match(markup, /type="button"[^>]*disabled/);
});
