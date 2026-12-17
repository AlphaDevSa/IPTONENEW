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
          receiptAttempts: [],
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

test('admin can retry a failed completed-application receipt without resubmitting', { timeout: 45_000 }, async () => {
  const page = await browser.newPage();
  let receiptPosts = 0;
  const application = {
    id: '456',
    reference: 'IPT-2026-000456',
    formKey: 'landline-numbers',
    orderName: 'Landline number order',
    customerEmail: 'customer@example.test',
    createdAt: '2026-12-10T08:00:00.000Z',
    expiresAt: '2099-12-10T08:00:00.000Z',
    submittedAt: '2026-12-11T08:00:00.000Z',
    customerReceiptStatus: 'failed' as 'failed' | 'sent',
    customerReceiptAttemptedAt: '2026-12-11T08:05:00.000Z',
    documentCount: 1,
    latestDeliveryStatus: null,
    latestDeliveryAt: null,
    details: {
      applicantType: 'individual' as const,
      fullName: 'Receipt Customer',
      email: 'customer@example.test',
      phone: '0836000152',
      addressLine1: '10 Example Road',
      addressLine2: '',
      suburb: 'Hatfield',
      city: 'Pretoria',
      province: 'Gauteng',
      postalCode: '0083',
      country: 'South Africa',
      idDocumentType: 'id' as const,
      idNumber: '9001015009087',
      companyName: '',
      companyRegistrationNumber: '',
      termsAccepted: true,
      termsAcceptedAt: '2026-12-11T08:00:00.000Z',
      termsUrl: 'https://iptone.co.za/terms-and-conditions',
    },
    documents: { proofOfAddress: { label: 'Proof of address', size: 256 } },
    deliveryAttempts: [],
    receiptAttempts: [{
      id: 'initial-receipt',
      source: 'submission' as const,
      delivery_status: 'failed' as const,
      attempted_at: '2026-12-11T08:05:00.000Z',
    }],
    paymentTotals: { amountDueNow: 'R0.00', monthlyRecurring: 'R0.00' },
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
          id: 'receipt-admin',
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
    if (path === '/api/admin/smtp-settings') return json(200, { configured: false, source: 'none' });
    if (path === '/api/admin/customer-applications') return json(200, { applications: [application] });
    if (path === '/api/admin/customer-applications/456' && request.method() === 'GET') {
      return json(200, { application });
    }
    if (path === '/api/admin/customer-applications/456/receipt/resend' && request.method() === 'POST') {
      receiptPosts += 1;
      if (receiptPosts === 1) {
        application.customerReceiptStatus = 'failed';
        application.customerReceiptAttemptedAt = '2026-12-17T10:05:00.000Z';
        application.receiptAttempts.unshift({
          id: 'failed-resend',
          source: 'admin_resend',
          delivery_status: 'failed',
          attempted_at: application.customerReceiptAttemptedAt,
        });
        return json(502, {
          error: 'The completed-application receipt could not be sent. The latest delivery result was recorded as failed.',
          customerReceiptStatus: 'failed',
          customerReceiptAttemptedAt: application.customerReceiptAttemptedAt,
        });
      }
      application.customerReceiptStatus = 'sent';
      application.customerReceiptAttemptedAt = '2026-12-17T10:10:00.000Z';
      application.receiptAttempts.unshift({
        id: 'successful-resend',
        source: 'admin_resend',
        delivery_status: 'sent',
        attempted_at: application.customerReceiptAttemptedAt,
      });
      return json(200, {
        sent: true,
        customerReceiptStatus: 'sent',
        customerReceiptAttemptedAt: application.customerReceiptAttemptedAt,
      });
    }
    return json(404, { error: 'Not found' });
  });

  try {
    page.on('dialog', (dialog) => dialog.accept());
    await page.goto(`${baseUrl}/admin/customer-applications`, { waitUntil: 'networkidle' });
    await page.getByText(application.reference).waitFor();
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await page.getByRole('table').getByText('Failed', { exact: true }).waitFor();
    await page.getByRole('heading', { name: 'Completed-application receipt history' }).waitFor();
    await page.getByText('Initial application submission', { exact: true }).waitFor();
    await page.getByRole('heading', { name: 'Application link email history' }).waitFor();
    await page.getByRole('button', { name: 'Retry receipt email' }).click();
    await page.getByRole('alert').getByText(/latest delivery result was recorded as failed/).waitFor();
    assert.equal(receiptPosts, 1);
    await page.getByText('Administrator resend', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Retry receipt email' }).click();
    await page.getByRole('status').getByText(/completed-application receipt was sent/).waitFor();
    assert.equal(receiptPosts, 2);
    await page.getByRole('table').getByText('Sent', { exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Retry receipt email' }).count(), 0);
  } finally {
    await page.close();
  }
});

test('admin sees missing-total warnings on submitted applications before retrying receipts on phones', { timeout: 45_000 }, async () => {
  const page = await browser.newPage();
  let paymentTotals: { amountDueNow: string | null; monthlyRecurring: string | null } = {
    amountDueNow: null,
    monthlyRecurring: 'R799.00',
  };
  const application = {
    id: '610',
    reference: 'IPT-2026-000610',
    formKey: 'landline-numbers',
    orderName: 'Landline number order',
    customerEmail: 'completed@example.test',
    createdAt: '2026-12-10T08:00:00.000Z',
    expiresAt: '2026-12-13T08:00:00.000Z',
    submittedAt: '2026-12-11T08:00:00.000Z',
    customerReceiptStatus: 'failed' as const,
    customerReceiptAttemptedAt: '2026-12-11T08:05:00.000Z',
    documentCount: 2,
    latestDeliveryStatus: null,
    latestDeliveryAt: null,
    details: {
      applicantType: 'individual' as const,
      fullName: 'Completed Applicant',
      email: 'completed@example.test',
      phone: '0836000152',
      addressLine1: '10 Example Road',
      addressLine2: '',
      suburb: 'Hatfield',
      city: 'Pretoria',
      province: 'Gauteng',
      postalCode: '0083',
      country: 'South Africa',
      idDocumentType: 'id' as const,
      idNumber: '9001015009087',
      companyName: '',
      companyRegistrationNumber: '',
      termsAccepted: true,
      termsAcceptedAt: '2026-12-11T08:00:00.000Z',
      termsUrl: 'https://iptone.co.za/terms-and-conditions',
    },
    documents: {},
    deliveryAttempts: [],
    receiptAttempts: [],
    paymentTotals,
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
    const path = new URL(route.request().url()).pathname;
    const json = async (status: number, body: unknown) => route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });

    if (path === '/api/auth/me') {
      return json(200, {
        user: {
          id: 'completed-receipt-admin',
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
    if (path === '/api/admin/smtp-settings') return json(200, { configured: true, source: 'admin' });
    if (path === '/api/admin/customer-applications') return json(200, { applications: [application] });
    if (path === '/api/admin/customer-applications/610' && route.request().method() === 'GET') {
      return json(200, { application: { ...application, paymentTotals } });
    }
    return json(404, { error: 'Not found' });
  });

  try {
    await page.goto(`${baseUrl}/admin/customer-applications`, { waitUntil: 'networkidle' });
    await page.getByText(application.reference).waitFor();
    await page.getByRole('button', { name: 'View', exact: true }).click();
    await page.getByRole('alert').getByText(
      'Missing due-now total. Confirm the amount before sending the customer receipt.',
      { exact: true },
    ).waitFor();
    assert.equal(
      await page.getByText('Missing — confirm before sending receipt', { exact: true }).count(),
      1,
    );
    await page.getByRole('button', { name: 'Retry receipt email' }).waitFor();

    await page.getByRole('button', { name: 'Close application details' }).click();
    paymentTotals = { amountDueNow: null, monthlyRecurring: null };
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'View', exact: true }).click();
    const combinedAlert = page.getByRole('alert').getByText(
      'Missing due-now and monthly recurring totals. Confirm the amounts before sending the customer receipt.',
      { exact: true },
    );
    await combinedAlert.waitFor();
    await combinedAlert.scrollIntoViewIfNeeded();
    const alertBounds = await combinedAlert.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      return {
        left: bounds.left,
        right: bounds.right,
        viewportWidth: window.innerWidth,
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
      };
    });
    assert.ok(alertBounds.left >= 0 && alertBounds.right <= alertBounds.viewportWidth);
    assert.ok(alertBounds.scrollWidth <= alertBounds.clientWidth + 1);

    const fieldWarnings = page.getByText('Missing — confirm before sending receipt', { exact: true });
    assert.equal(await fieldWarnings.count(), 2);
    for (const [index, expectedLabel] of ['Due now', 'Monthly recurring'].entries()) {
      const warning = fieldWarnings.nth(index);
      await warning.scrollIntoViewIfNeeded();
      const cardText = await warning.locator('..').innerText();
      assert.ok(cardText.toLowerCase().includes(expectedLabel.toLowerCase()));
      const bounds = await warning.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return {
          left: rect.left,
          right: rect.right,
          viewportWidth: window.innerWidth,
          clientWidth: element.clientWidth,
          scrollWidth: element.scrollWidth,
        };
      });
      assert.ok(bounds.left >= 0 && bounds.right <= bounds.viewportWidth);
      assert.ok(bounds.scrollWidth <= bounds.clientWidth + 1);
    }
    await page.getByRole('button', { name: 'Retry receipt email' }).waitFor();
  } finally {
    await page.close();
  }
});
