import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright-core';

const baseUrl = (process.env.SSR_TEST_BASE_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');
const appOrigin = new URL(baseUrl).origin;
let browser: Browser;

before(async () => {
  const response = await fetch(baseUrl);
  assert.equal(response.status, 200);
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/repl/tools/bin/chromium',
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
});

after(async () => {
  await browser?.close();
});

test('admin settings show WhatsApp and SMTP tabs without exposing saved credentials', { timeout: 45_000 }, async () => {
  const page = await browser.newPage();
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === appOrigin || url.protocol === 'data:' || url.protocol === 'blob:') {
      await route.continue();
    } else {
      await route.abort();
    }
  });
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const responses: Record<string, unknown> = {
      '/api/auth/me': {
        user: {
          id: 'settings-admin',
          email: 'admin@example.test',
          firstName: 'Admin',
          lastName: 'User',
          whatsappNumber: '',
          role: 'admin',
          isActive: true,
          emailVerified: true,
          isPrimaryAdmin: true,
        },
      },
      '/api/admin/referrals': { referrals: [], commissions: [] },
      '/api/admin/referral-service-rates': { serviceRates: [] },
      '/api/admin/smtp-settings': {
        configured: true,
        source: 'admin',
        host: 'mail.example.test',
        port: 587,
        secure: false,
        username: 'mailer@example.test',
        fromEmail: 'mailer@example.test',
        passwordSaved: true,
        submissionRecipients: ['admin@example.test'],
      },
      '/api/admin/whatsapp-settings': {
        configured: true,
        source: 'admin',
        phoneNumberId: '123456789012345',
        templateName: 'iptone_order_otp',
        templateLanguage: 'en_US',
        apiVersion: 'v23.0',
        accessTokenSaved: true,
      },
      '/api/admin/payfast-settings': {
        configured: true,
        source: 'admin',
        merchantId: '10000100',
        mode: 'sandbox',
        merchantKeySaved: true,
        passphraseSaved: true,
      },
    };
    const body = responses[path];
    await route.fulfill({
      status: body ? 200 : 404,
      contentType: 'application/json',
      body: JSON.stringify(body || { error: 'Not found' }),
    });
  });

  try {
    await page.goto(`${baseUrl}/admin/settings?tab=whatsapp`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'WhatsApp Business connection' }).waitFor();
    await page.getByText(/Customers must provide a WhatsApp number with every order/).waitFor();
    const settingsHeader = page.locator('header').filter({ hasText: 'IPT One Telecoms · Administration' });
    assert.equal(
      await settingsHeader.evaluate((element) => getComputedStyle(element).backgroundColor),
      'rgb(0, 83, 155)',
    );
    assert.equal(
      await page.getByRole('button', { name: 'Save WhatsApp settings' })
        .evaluate((element) => getComputedStyle(element).backgroundColor),
      'rgb(29, 78, 216)',
    );
    assert.equal(await page.getByLabel('Meta access token').inputValue(), '');
    assert.match(await page.getByLabel('Meta access token').getAttribute('placeholder') || '', /Saved token is protected/);

    await page.getByRole('tab', { name: 'SMTP' }).click();
    await page.getByRole('heading', { name: 'Email delivery via SMTP' }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('tab'), 'smtp');
    assert.equal(await page.getByLabel('SMTP password').inputValue(), '');

    await page.getByRole('tab', { name: 'WhatsApp Business' }).click();
    await page.getByRole('heading', { name: 'WhatsApp Business connection' }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('tab'), 'whatsapp');

    await page.getByRole('tab', { name: 'PayFast' }).click();
    await page.getByRole('heading', { name: 'PayFast payment settings' }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('tab'), 'payfast');
    assert.match(await page.getByLabel('Merchant key').getAttribute('placeholder') || '', /Saved key is protected/);
    assert.equal(await page.getByLabel('Merchant key').inputValue(), '');
    assert.match(
      await page.getByText(/Customer completion emails can offer PayFast/).textContent() || '',
      /Recurring billing requires your PayFast passphrase/,
    );
    assert.match(
      await page.getByText(/Required for recurring subscriptions/).textContent() || '',
      /one-time payments can work without it/i,
    );
    assert.equal(await page.getByRole('button', { name: 'Test saved connection' }).count(), 0);
    assert.equal(await page.getByRole('button', { name: /Pay now|Start recurring billing|Checkout/i }).count(), 0);
  } finally {
    await page.close();
  }
});
