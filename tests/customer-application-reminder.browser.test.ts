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

test('admin can send a reminder from a pending application', { timeout: 45_000 }, async () => {
  const page = await browser.newPage();
  let reminderPosts = 0;
  const pendingApplication = {
    id: '789',
    reference: 'IPT-2026-000789',
    formKey: 'landline-numbers',
    orderName: 'Landline number order',
    customerEmail: 'customer@example.test',
    createdAt: '2026-12-10T08:00:00.000Z',
    expiresAt: '2099-12-10T08:00:00.000Z',
    submittedAt: null,
    documentCount: 0,
    latestDeliveryStatus: null,
    latestDeliveryAt: null,
  };
  let customerEmailTestPosts = 0;
  let failCustomerEmailTest = false;
  let paymentTotals: { amountDueNow: string | null; monthlyRecurring: string | null } = {
    amountDueNow: 'R0.00',
    monthlyRecurring: null,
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
          id: 'reminder-admin',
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
    if (path === '/api/admin/referrals') return json(200, { referrals: [], commissions: [] });
    if (path === '/api/admin/referral-service-rates') return json(200, { serviceRates: [] });
    if (path === '/api/admin/smtp-settings') {
      return json(200, { configured: false, source: 'none' });
    }
    if (path === '/api/admin/customer-applications') {
      return json(200, { applications: [pendingApplication] });
    }
    if (path === '/api/admin/customer-applications/789' && request.method() === 'GET') {
      return json(200, {
        application: {
          ...pendingApplication,
          details: null,
          documents: {},
          deliveryAttempts: [],
          paymentTotals,
        },
      });
    }
    if (path === '/api/admin/customer-applications/789/remind' && request.method() === 'POST') {
      reminderPosts += 1;
      return json(200, {
        sent: true,
        reference: pendingApplication.reference,
        expiresAt: '2099-12-13T08:00:00.000Z',
      });
    }
    if (path === '/api/admin/customer-application-email/template' && request.method() === 'GET') {
      return json(200, {
        template: {
          subject: 'Order received {{order_reference}}',
          htmlBody: '<p>{{order_reference}} · {{amount_due_now}} · {{monthly_recurring}}</p>',
          updatedAt: null,
        },
      });
    }
    if (path === '/api/admin/customer-application-email/test' && request.method() === 'POST') {
      customerEmailTestPosts += 1;
      assert.deepEqual(request.postDataJSON(), { to: 'admin@example.test' });
      if (failCustomerEmailTest) {
        return json(502, { error: 'Unable to send the test email. Check the SMTP settings and try again.' });
      }
      return json(200, { sent: true, to: 'admin@example.test' });
    }
    return json(404, { error: 'Not found' });
  });

  try {
    page.on('dialog', (dialog) => dialog.accept());
    await page.goto(`${baseUrl}/admin/customer-applications`, { waitUntil: 'networkidle' });
    await page.getByText(pendingApplication.reference).waitFor();
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await page.getByRole('alert').getByText(/Missing monthly recurring total/).waitFor();
    await page.getByText('R0.00', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Close application details' }).click();
    paymentTotals = { amountDueNow: null, monthlyRecurring: null };
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await page.getByRole('alert').getByText(
      'Missing due-now and monthly recurring totals. Confirm the amounts before sending the customer receipt.',
      { exact: true },
    ).waitFor();
    assert.equal(
      await page.getByText('Missing — confirm before sending receipt', { exact: true }).count(),
      2,
    );
    await page.getByRole('button', { name: 'Send reminder email' }).waitFor();
    await page.getByRole('button', { name: 'Send reminder email' }).click();
    await page.getByRole('status').getByText(/A reminder email was sent/).waitFor();
    assert.equal(reminderPosts, 1);
    await page.getByRole('button', { name: 'Close application details' }).click();
    await page.getByRole('button', { name: 'Edit completion email' }).click();
    await page.getByRole('heading', { name: 'Completed application customer email' }).waitFor();
    await page.getByLabel('Test recipient').fill('admin@example.test');
    await page.getByRole('button', { name: 'Send test email' }).click();
    await page.getByRole('status').getByText(/Test customer email sent to admin@example\.test/).waitFor();
    assert.equal(customerEmailTestPosts, 1);
    failCustomerEmailTest = true;
    await page.getByRole('button', { name: 'Send test email' }).click();
    await page.getByRole('alert').getByText(/Check the SMTP settings and try again/).waitFor();
    assert.equal(customerEmailTestPosts, 2);
    await page.getByRole('button', { name: 'Preview application form' }).click();
    const termsCheckbox = page.locator('input[name="termsAccepted"]');
    await termsCheckbox.waitFor();
    assert.equal(await termsCheckbox.isChecked(), true);
    assert.equal(await termsCheckbox.isDisabled(), true);
    assert.equal(
      await page.getByRole('link', { name: 'Terms and Conditions' }).getAttribute('href'),
      'https://iptone.co.za/terms-and-conditions',
    );
  } finally {
    await page.close();
  }
});
