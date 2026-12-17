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

test('admin can approve an awaiting affiliate from Referral Profiles', { timeout: 45_000 }, async () => {
  const page = await browser.newPage();
  let active = false;
  let approvalRequests = 0;
  const approvalEmailTemplate = {
    id: 22,
    name: 'Affiliate approval welcome',
    slug: 'approval-welcome',
    subject: 'Your IPT One affiliate account is approved, {{first_name}}',
    html_body: '<h1>Welcome {{first_name}}</h1><p>Your affiliate link: {{referral_link}}</p><p>Join Facebook Groups and post your link.</p><ol><li>Do not join too many groups in one day; aim for about 5 to 10.</li></ol>',
    is_active: true,
    send_on_signup: false,
    send_on_approval: true,
    created_at: '2026-12-17T10:00:00.000Z',
    updated_at: '2026-12-17T10:00:00.000Z',
  };
  let templateUpdate: Record<string, unknown> | undefined;
  const affiliate = {
    id: 17,
    display_name: 'Pending Partner',
    email: 'partner@example.test',
    company_name: 'Example Partner Ltd',
    phone: '0836000152',
    referral_code: 'IPT-PENDING17',
    landing_path: '/',
    commission_percent: '5.00',
    created_at: '2026-12-14T10:00:00.000Z',
    clicks: 0,
    leads: 0,
    outstanding_cents: 0,
    paid_cents: 0,
  };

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
    const json = async (status: number, body: unknown) => route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });

    if (path === '/api/auth/me') {
      return json(200, {
        user: {
          id: 'affiliate-approval-admin',
          email: 'admin@example.test',
          firstName: 'Admin',
          lastName: 'User',
          whatsappNumber: '',
          role: 'admin',
          isActive: true,
          emailVerified: true,
          isPrimaryAdmin: true,
        },
      });
    }
    if (path === '/api/admin/referrals') {
      return json(200, {
        referrals: [{ ...affiliate, is_active: active }],
        commissions: [],
      });
    }
    if (path === '/api/admin/referral-service-rates') return json(200, { serviceRates: [] });
    if (path === '/api/admin/email-templates' && request.method() === 'GET') {
      return json(200, { templates: [approvalEmailTemplate], smtpConfigured: true });
    }
    if (path === '/api/admin/email-templates/22' && request.method() === 'PATCH') {
      templateUpdate = JSON.parse(request.postData() || '{}') as Record<string, unknown>;
      return json(200, { template: { ...approvalEmailTemplate, ...templateUpdate } });
    }
    if (path === '/api/admin/smtp-settings') return json(200, { configured: false });
    if (path === '/api/admin/referrals/17/approve' && request.method() === 'POST') {
      approvalRequests += 1;
      active = true;
      return json(200, { approved: true, id: 17, emailStatus: 'sent' });
    }
    return json(404, { error: 'Not found' });
  });

  try {
    page.on('dialog', (dialog) => dialog.accept());
    await page.goto(`${baseUrl}/admin/profiles`, { waitUntil: 'networkidle' });
    await page.getByText('Pending Partner', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    await page.getByRole('status').getByText(/Pending Partner was approved.*welcome email was sent/).waitFor();
    assert.equal(approvalRequests, 1);
    await page.getByText('Active', { exact: true }).waitFor();

    await page.goto(`${baseUrl}/admin/affiliate-emails`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Affiliate email templates', exact: true }).waitFor();
    const approvalTrigger = page.getByLabel('Send this template when an admin approves an affiliate');
    assert.equal(await approvalTrigger.isChecked(), true);
    await page.frameLocator('iframe[title="Affiliate email preview"]').getByText('Your affiliate link:', { exact: false }).waitFor();
    await page.frameLocator('iframe[title="Affiliate email preview"]').getByText('Join Facebook Groups and post your link.', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Save changes', exact: true }).click();
    await page.getByRole('status').getByText('Email template updated.', { exact: true }).waitFor();
    assert.equal(templateUpdate?.sendOnApproval, true);
  } finally {
    await page.close();
  }
});
