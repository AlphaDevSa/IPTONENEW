import assert from 'node:assert/strict';
import test from 'node:test';
import { submitOrderEmail } from '../orderEmailSubmission';

test('uses Formspree only when SMTP is explicitly not configured', async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const calls: { url: string; body?: string }[] = [];
  const events: CustomEvent[] = [];
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { dispatchEvent: (event: CustomEvent) => { events.push(event); return true; } },
  });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, body: init?.body?.toString() });
    if (url === '/api/order-emails/submit') {
      return new Response(JSON.stringify({
        code: 'smtp_not_configured',
        captureToken: 'b3919506-5aa8-422c-8a6e-f184f7ff0c5f',
        applicationReference: 'IPT-2026-000123',
        applicationPath: '/customer-application#token=abcdefghij_0123456789-abcdefghij_0123456789',
      }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }) as typeof fetch;

  try {
    const result = await submitOrderEmail(
      'vodia-pbx',
      { email: 'sample@example.com', _subject: 'Sample order' },
      '/api/form-submissions/forward',
    );
    assert.equal(result.status, 200);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, '/api/order-emails/submit');
    assert.equal(calls[1].url, '/api/form-submissions/forward');
    assert.equal(JSON.parse(calls[1].body || '{}').email, 'sample@example.com');
    assert.equal(JSON.parse(calls[1].body || '{}')._captureToken, 'b3919506-5aa8-422c-8a6e-f184f7ff0c5f');
    assert.equal(events.length, 1);
    assert.deepEqual(events[0].detail, {
      reference: 'IPT-2026-000123',
      path: '/customer-application#token=abcdefghij_0123456789-abcdefghij_0123456789',
    });
  } finally {
    globalThis.fetch = originalFetch;
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('does not fall back after an email delivery error', async () => {
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    calls.push(String(input));
    return new Response(JSON.stringify({ code: 'email_delivery_failed' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const result = await submitOrderEmail('vodia-pbx', { email: 'sample@example.com' }, '/api/form-submissions/forward');
    assert.equal(result.status, 502);
    assert.deepEqual(calls, ['/api/order-emails/submit']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
