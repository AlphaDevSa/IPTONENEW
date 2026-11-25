import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright-core';

const baseUrl = (process.env.SSR_TEST_BASE_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');
const appOrigin = new URL(baseUrl).origin;

let browser: Browser;

before(async () => {
  const response = await fetch(baseUrl).catch((error: unknown) => {
    throw new Error(`Cannot reach ${baseUrl}; start the application before running affiliate-auth tests.`, { cause: error });
  });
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

const openAuthPage = async (path: string) => {
  const page = await browser.newPage();
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === appOrigin || url.protocol === 'data:' || url.protocol === 'blob:') {
      await route.continue();
    } else {
      await route.abort();
    }
  });
  await page.goto(`${baseUrl}${path}`, { waitUntil: 'load', timeout: 30_000 });
  await page.route('**/api/auth/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/auth/me') {
      await route.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"Not signed in"}' });
      return;
    }
    await route.continue();
  });
  return page;
};

const affiliateUser = {
  id: 'browser-test-user',
  email: 'affiliate-browser@example.test',
  firstName: 'Browser',
  lastName: 'Affiliate',
  whatsappNumber: '0825550100',
  role: 'affiliate',
  isActive: false,
  emailVerified: false,
};

test('affiliate sign-up validates and sends the entered profile to the account API', { timeout: 45_000 }, async () => {
  const page = await openAuthPage('/sign-up');
  let submitted: Record<string, unknown> | undefined;

  await page.route('**/api/auth/register', async (route) => {
    submitted = JSON.parse(route.request().postData() || '{}') as Record<string, unknown>;
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({ user: affiliateUser, welcomeEmailStatus: 'no_template' }),
    });
  });

  try {
    const form = page.locator('form');
    assert.equal(await form.evaluate((element) => (element as HTMLFormElement).checkValidity()), false);
    await form.getByLabel('Name', { exact: true }).fill('Browser');
    await form.getByLabel('Last name', { exact: true }).fill('Affiliate');
    const whatsappInput = form.getByLabel('WhatsApp Number');
    await whatsappInput.fill('+27 82 555 0100');
    assert.equal(await whatsappInput.evaluate((element) => (element as HTMLInputElement).checkValidity()), false);
    await whatsappInput.fill('0825550100');
    await form.getByLabel('Email address').fill('affiliate-browser@example.test');
    await form.locator('input[type="password"]').fill('BrowserTestPass123!');
    await form.getByRole('button', { name: 'Create account', exact: true }).click();
    await page.waitForURL(`${baseUrl}/referral/dashboard`);

    assert.deepEqual(submitted, {
      name: 'Browser',
      lastName: 'Affiliate',
      whatsappNumber: '0825550100',
      email: 'affiliate-browser@example.test',
      password: 'BrowserTestPass123!',
    });
  } finally {
    await page.close();
  }
});

test('affiliate sign-in shows server errors and routes a successful sign-in', { timeout: 45_000 }, async () => {
  const page = await openAuthPage('/sign-in');
  const attempts: Record<string, unknown>[] = [];
  let shouldFail = true;

  await page.route('**/api/auth/login', async (route) => {
    attempts.push(JSON.parse(route.request().postData() || '{}') as Record<string, unknown>);
    if (shouldFail) {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: '{"error":"Test-only sign-in failure"}',
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ user: affiliateUser }),
    });
  });

  try {
    const form = page.locator('form');
    await form.getByLabel('Email address').fill('affiliate-browser@example.test');
    await form.getByLabel('Password').fill('BrowserTestPass123!');
    await form.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByRole('alert').getByText('Test-only sign-in failure', { exact: true }).waitFor({ state: 'visible' });

    shouldFail = false;
    await form.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.waitForURL(`${baseUrl}/referral/dashboard`);
    assert.equal(attempts.length, 2);
    assert.equal(attempts[1].email, 'affiliate-browser@example.test');
  } finally {
    await page.close();
  }
});

test('affiliate password reset validates matching passwords and submits its token', { timeout: 45_000 }, async () => {
  const page = await openAuthPage('/reset-password?token=browser-test-reset');
  let submitted: Record<string, unknown> | undefined;

  await page.route('**/api/auth/reset-password', async (route) => {
    submitted = JSON.parse(route.request().postData() || '{}') as Record<string, unknown>;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{"ok":true}',
    });
  });

  try {
    const form = page.locator('form');
    await form.getByLabel('New password', { exact: true }).fill('NewBrowserPass123!');
    await form.getByLabel('Confirm new password', { exact: true }).fill('DifferentBrowserPass123!');
    await form.getByRole('button', { name: 'Update password', exact: true }).click();
    await page.getByRole('alert').getByText('The passwords do not match.', { exact: true }).waitFor({ state: 'visible' });
    assert.equal(submitted, undefined, 'a mismatched confirmation must not make an API request');

    await form.getByLabel('Confirm new password', { exact: true }).fill('NewBrowserPass123!');
    await form.getByRole('button', { name: 'Update password', exact: true }).click();
    await page.getByRole('status').getByText('Password updated. Redirecting to sign in…', { exact: true })
      .waitFor({ state: 'visible' });
    assert.deepEqual(submitted, {
      token: 'browser-test-reset',
      password: 'NewBrowserPass123!',
    });
  } finally {
    await page.close();
  }
});
