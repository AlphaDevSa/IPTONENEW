import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Route } from 'playwright-core';

const baseUrl = (process.env.SSR_TEST_BASE_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');
const appOrigin = new URL(baseUrl).origin;
let browser: Browser;

before(async () => {
  const response = await fetch(baseUrl).catch((error: unknown) => {
    throw new Error(`Cannot reach ${baseUrl}; start the application before running admin member browser tests.`, { cause: error });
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

const sendJson = async (route: Route, status: number, body: unknown) => {
  await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
};

test('primary admin can add a member and see a one-time setup link', { timeout: 45_000 }, async () => {
  const page = await browser.newPage();
  const submissions: Record<string, unknown>[] = [];
  let memberAdded = false;
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === appOrigin || url.protocol === 'data:' || url.protocol === 'blob:') {
      await route.continue();
    } else {
      await route.abort();
    }
  });
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const body = request.postData();
    if (path === '/api/auth/me') {
      await sendJson(route, 200, {
        user: {
          id: 'browser-primary',
          email: 'primary@example.test',
          firstName: 'Primary',
          lastName: 'Admin',
          whatsappNumber: '',
          role: 'admin',
          isActive: true,
          emailVerified: true,
          isPrimaryAdmin: true,
        },
      });
      return;
    }
    if (path === '/api/admin/referrals') {
      await sendJson(route, 200, { referrals: [], commissions: [] });
      return;
    }
    if (path === '/api/admin/referral-service-rates') {
      await sendJson(route, 200, { serviceRates: [] });
      return;
    }
    if (path === '/api/admin/smtp-settings') {
      await sendJson(route, 200, {
        configured: false,
        source: 'none',
        host: '',
        port: 587,
        secure: false,
        username: '',
        fromEmail: '',
        passwordSaved: false,
        submissionRecipients: [],
      });
      return;
    }
    if (path === '/api/admin/members' && request.method() === 'GET') {
      await sendJson(route, 200, {
        members: [{
          id: 'browser-primary',
          email: 'primary@example.test',
          first_name: 'Primary',
          last_name: 'Admin',
          is_active: true,
          is_primary: true,
          created_at: '2026-01-01T00:00:00.000Z',
        }, ...(memberAdded ? [{
          id: 'browser-member',
          email: 'new-admin@example.test',
          first_name: 'New',
          last_name: 'Admin',
          is_active: true,
          is_primary: false,
          created_at: '2026-12-03T00:00:00.000Z',
        }] : [])],
      });
      return;
    }
    if (path === '/api/admin/members' && request.method() === 'POST') {
      const parsed = JSON.parse(body || '{}') as Record<string, unknown>;
      submissions.push(parsed);
      memberAdded = true;
      await sendJson(route, 201, {
        member: {
          id: 'browser-member',
          email: String(parsed.email),
          first_name: String(parsed.firstName),
          last_name: String(parsed.lastName),
          is_active: true,
          created_at: '2026-12-03T00:00:00.000Z',
        },
        setupPath: '/reset-password?token=one-use-token',
        expiresAt: '2026-12-03T00:30:00.000Z',
      });
      return;
    }
    await sendJson(route, 404, { error: 'Not mocked' });
  });

  try {
    await page.goto(`${baseUrl}/admin/members`, { waitUntil: 'load', timeout: 30_000 });
    await page.getByRole('heading', { name: 'Add an admin member' }).waitFor();
    await page.getByLabel('First name').fill('New');
    await page.getByLabel('Last name').fill('Admin');
    await page.getByLabel('Email address').fill('new-admin@example.test');
    await page.getByRole('button', { name: 'Add admin member' }).click();
    await page.getByRole('status').filter({ hasText: 'Admin access added for new-admin@example.test' }).waitFor();
    assert.deepEqual(submissions, [{
      firstName: 'New',
      lastName: 'Admin',
      email: 'new-admin@example.test',
    }]);
    assert.match(await page.getByLabel('One-time password setup link').inputValue(), /\/reset-password\?token=one-use-token$/);
    await page.getByText('new-admin@example.test', { exact: true }).waitFor();
  } finally {
    await page.close();
  }
});
