import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page, type Route } from 'playwright-core';
import { affiliateLandingPages, affiliateTrackedUrl } from '../affiliateLandingPages';

const baseUrl = (process.env.SSR_TEST_BASE_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');
const appOrigin = new URL(baseUrl).origin;

let browser: Browser;

before(async () => {
  const response = await fetch(baseUrl).catch((error: unknown) => {
    throw new Error(`Cannot reach ${baseUrl}; start the application before running referral dashboard tests.`, { cause: error });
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

const affiliateUser = {
  id: 'browser-affiliate',
  email: 'affiliate-browser@example.test',
  firstName: 'Browser',
  lastName: 'Affiliate',
  whatsappNumber: '0825550100',
  role: 'affiliate',
  isActive: true,
  emailVerified: true,
};

const adminUser = { ...affiliateUser, id: 'browser-admin', role: 'admin' };

const profile = {
  id: 1,
  referral_code: 'IPT-BROWSER-001',
  landing_path: '/',
  display_name: 'Browser Affiliate',
  email: 'affiliate-browser@example.test',
  company_name: 'Browser Test Co',
  phone: '0105550100',
  commission_percent: 5,
  is_active: true,
  created_at: '2026-01-01T00:00:00.000Z',
  clicks: 2,
  leads: 1,
  outstanding_cents: 0,
  paid_cents: 0,
};

type CommissionFixture = {
  id: number;
  profile_id: number;
  amount_cents: number;
  currency: string;
  description: string;
  status: 'pending' | 'approved' | 'paid';
  created_at: string;
  paid_at: string | null;
};

type CommissionStatusHistoryFixture = {
  id: number;
  commission_id: number;
  previous_status: CommissionFixture['status'];
  new_status: CommissionFixture['status'];
  changed_by: string;
  changed_by_email: string;
  changed_at: string;
  reason: string | null;
};

const sendJson = async (route: Route, status: number, body: unknown) => {
  await route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
};

const installApiMocks = async (
  page: Page,
  user: typeof affiliateUser | typeof adminUser,
  requests: { path: string; method: string; body?: Record<string, unknown> }[],
  referralProfile = profile,
  commissions: CommissionFixture[] = [],
  handleCommissionPost?: (route: Route, body: Record<string, unknown> | undefined) => Promise<void>,
  initialCommissionHistory: CommissionStatusHistoryFixture[] = [],
) => {
  const deletedSubmissionIds = new Set<number>();
  let serviceRates: { profile_id: number; service_path: string; commission_percent: string }[] = [];
  const commissionLedger = commissions.map((commission) => ({ ...commission }));
  const commissionStatusHistory = initialCommissionHistory.map((entry) => ({ ...entry }));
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
    const parsedBody = body ? JSON.parse(body) as Record<string, unknown> : undefined;
    requests.push({ path, method: request.method(), body: parsedBody });

    if (path === '/api/auth/me' && request.method() === 'GET') {
      await sendJson(route, 200, { user });
      return;
    }
    if (path === '/api/auth/logout' && request.method() === 'POST') {
      await sendJson(route, 200, { success: true });
      return;
    }
    if (path === '/api/referrals/me' && request.method() === 'GET') {
      await sendJson(route, 200, {
        role: 'affiliate',
        profile: referralProfile,
        activity: { clicks: 2, leads: 1 },
        commissions: [],
        bankDetails: null,
      });
      return;
    }
    if (path === '/api/admin/referrals' && request.method() === 'GET') {
      const paidCents = commissionLedger
        .filter((commission) => commission.status === 'paid')
        .reduce((total, commission) => total + commission.amount_cents, 0);
      const outstandingCents = commissionLedger
        .filter((commission) => commission.status !== 'paid')
        .reduce((total, commission) => total + commission.amount_cents, 0);
      await sendJson(route, 200, {
        referrals: [{ ...profile, paid_cents: paidCents, outstanding_cents: outstandingCents }],
        commissions: commissionLedger.map((commission) => ({
          ...commission,
          display_name: profile.display_name,
          referral_code: profile.referral_code,
        })),
      });
      return;
    }
    if (path === '/api/admin/commissions' && request.method() === 'POST') {
      if (handleCommissionPost) {
        await handleCommissionPost(route, parsedBody);
      } else {
        await sendJson(route, 200, { saved: true });
      }
      return;
    }
    if (/^\/api\/admin\/commissions\/\d+$/.test(path) && request.method() === 'PATCH') {
      const commissionId = Number(path.split('/').at(-1));
      const commission = commissionLedger.find((item) => item.id === commissionId);
      if (commission && (parsedBody?.status === 'pending' || parsedBody?.status === 'approved' || parsedBody?.status === 'paid')) {
        const previousStatus = commission.status;
        commission.status = parsedBody.status;
        commission.paid_at = parsedBody.status === 'paid' ? new Date().toISOString() : null;
        commissionStatusHistory.push({
          id: commissionStatusHistory.length + 1,
          commission_id: commission.id,
          previous_status: previousStatus,
          new_status: commission.status,
          changed_by: adminUser.id,
          changed_by_email: adminUser.email,
          changed_at: new Date().toISOString(),
          reason: typeof parsedBody.reason === 'string' ? parsedBody.reason.trim() || null : null,
        });
      }
      await sendJson(route, commission ? 200 : 404, { updated: Boolean(commission) });
      return;
    }
    if (/^\/api\/admin\/commissions\/\d+\/status-history$/.test(path) && request.method() === 'GET') {
      const commissionId = Number(path.split('/')[4]);
      await sendJson(route, 200, {
        history: commissionStatusHistory.filter((entry) => entry.commission_id === commissionId).reverse(),
      });
      return;
    }
    if (path === '/api/admin/referral-service-rates' && request.method() === 'GET') {
      await sendJson(route, 200, { serviceRates });
      return;
    }
    if (/^\/api\/admin\/referrals\/\d+\/service-rates$/.test(path) && request.method() === 'PUT') {
      const profileId = Number(path.split('/')[4]);
      serviceRates = serviceRates.filter((rate) => !(
        rate.profile_id === profileId && rate.service_path === parsedBody?.servicePath
      ));
      if (parsedBody?.commissionPercent !== null) {
        serviceRates.push({
          profile_id: profileId,
          service_path: String(parsedBody?.servicePath),
          commission_percent: String(parsedBody?.commissionPercent),
        });
      }
      await sendJson(route, 200, {
        saved: true,
        serviceRate: serviceRates.find((rate) => rate.profile_id === profileId && rate.service_path === parsedBody?.servicePath),
      });
      return;
    }
    if (path === '/api/admin/form-submissions' && request.method() === 'GET') {
      const submissions = [
        {
          id: 1,
          form_name: 'New Contact Enquiry',
          source_path: '/contact',
          submitted_email: 'customer@example.test',
          fields: { name: 'Browser Customer', email: 'customer@example.test', message: 'Please call me.' },
          channel: 'formspree',
          delivery_status: 'email_pending',
          created_at: '2026-11-24T09:00:00.000Z',
        },
        {
          id: 2,
          form_name: 'Number Porting Order',
          source_path: '/services/number-porting',
          submitted_email: 'order@example.test',
          fields: { name: 'Order Customer', email: 'order@example.test', number_count: '2' },
          channel: 'order_email',
          delivery_status: 'sent',
          created_at: '2026-11-25T09:00:00.000Z',
        },
        {
          id: 3,
          form_name: 'Affiliate Sign-up',
          source_path: '/sign-up',
          submitted_email: 'affiliate@example.test',
          fields: { name: 'Browser Affiliate', email: 'affiliate@example.test' },
          channel: 'affiliate_signup',
          delivery_status: 'received',
          created_at: '2026-11-26T09:00:00.000Z',
        },
      ].filter((submission) => !deletedSubmissionIds.has(submission.id));
      await sendJson(route, 200, {
        submissions,
        total: submissions.length,
        forms: submissions.map((submission) => submission.form_name),
      });
      return;
    }
    if (/^\/api\/admin\/form-submissions\/\d+$/.test(path) && request.method() === 'DELETE') {
      deletedSubmissionIds.add(Number(path.split('/').at(-1)));
      await sendJson(route, 200, { deleted: true });
      return;
    }
    if (path === '/api/admin/form-submissions/bulk-delete' && request.method() === 'POST') {
      const ids = Array.isArray(parsedBody?.ids) ? parsedBody.ids.map(Number) : [];
      ids.forEach((id) => deletedSubmissionIds.add(id));
      await sendJson(route, 200, { deletedIds: ids, count: ids.length });
      return;
    }
    if (path === '/api/admin/email-templates' && request.method() === 'GET') {
      await sendJson(route, 200, { templates: [], smtpConfigured: true });
      return;
    }
    if (path === '/api/admin/email-templates/test' && request.method() === 'POST') {
      await sendJson(route, 200, { sent: true, to: parsedBody?.to });
      return;
    }
    if (path === '/api/order-emails/admin' && request.method() === 'GET') {
      await sendJson(route, 200, { templates: [], smtpConfigured: true, salesEmail: 'admin@iptone.co.za' });
      return;
    }
    if (/^\/api\/order-emails\/admin\/[^/]+\/(?:sales|customer)\/test$/.test(path) && request.method() === 'POST') {
      requests.push({ path, method: request.method(), body: parsedBody });
      await sendJson(route, 200, { sent: true, to: parsedBody?.to });
      return;
    }
    if (path === '/api/admin/smtp-settings' && request.method() === 'GET') {
      await sendJson(route, 200, {
        configured: true,
        source: 'none',
        host: '',
        port: 587,
        secure: false,
        username: '',
        fromEmail: '',
        passwordSaved: false,
        submissionRecipients: ['admin@iptone.co.za'],
      });
      return;
    }
    if (path === '/api/admin/smtp-settings' && request.method() === 'PUT') {
      await sendJson(route, 200, {
        configured: true,
        source: 'admin',
        host: parsedBody?.host || '',
        port: Number(parsedBody?.port || 587),
        secure: Boolean(parsedBody?.secure),
        username: parsedBody?.username || '',
        fromEmail: parsedBody?.fromEmail || '',
        passwordSaved: true,
        submissionRecipients: parsedBody?.submissionRecipients || ['admin@iptone.co.za'],
      });
      return;
    }
    if (path === '/api/referrals/me/landing-page' && request.method() === 'PUT') {
      await sendJson(route, 200, { landingPath: parsedBody?.landingPath });
      return;
    }
    await sendJson(route, 200, {});
  });
};

const chooseNativeOptionByLabel = async (select: import('playwright-core').Locator, label: string) => {
  const index = await select.locator('option').evaluateAll((options, target) => (
    options.findIndex((option) => option.textContent?.trim() === target)
  ), label);
  assert.ok(index > 0, `the dropdown should contain "${label}" after its placeholder`);
  const value = await select.locator('option').nth(index).getAttribute('value');
  await select.click();
  const listbox = select.page().getByRole('listbox').last();
  await listbox.waitFor({ state: 'visible' });
  await listbox.getByRole('option', { name: label, exact: true }).click();
  await listbox.waitFor({ state: 'hidden' });
  assert.equal(await select.inputValue(), value);
  return value ?? '';
};

test('signed-in admins can stay on the public home page', { timeout: 30_000 }, async () => {
  const page = await browser.newPage();
  const requests: { path: string; method: string; body?: Record<string, unknown> }[] = [];
  await installApiMocks(page, adminUser, requests);

  try {
    await page.goto(`${baseUrl}/`, { waitUntil: 'load', timeout: 30_000 });
    await page.getByRole('heading', { name: 'Business VoIP, Hosted PBX & Fibre Solutions in South Africa' })
      .waitFor({ state: 'visible' });
    assert.equal(new URL(page.url()).pathname, '/');
  } finally {
    await page.close();
  }
});

test('commission retry reuses its request ID after refresh and clears it after save', { timeout: 45_000 }, async () => {
  const page = await browser.newPage();
  const requests: { path: string; method: string; body?: Record<string, unknown> }[] = [];
  let commissionPostCount = 0;
  await installApiMocks(page, adminUser, requests, profile, [], async (route) => {
    commissionPostCount += 1;
    if (commissionPostCount === 1) {
      await route.abort('failed');
    } else if (commissionPostCount === 2) {
      await sendJson(route, 200, { saved: true, duplicate: true, commissionId: 27 });
    } else {
      await sendJson(route, 201, { saved: true, commissionId: 28 });
    }
  });

  const fillCommission = async (description: string, saleAmount = '1000') => {
    const commissionForm = page.locator('form').nth(0);
    const referralPartner = commissionForm.getByLabel('Referral partner');
    await chooseNativeOptionByLabel(referralPartner, 'Browser Affiliate · IPT-BROWSER-001 · 5.00%');
    await chooseNativeOptionByLabel(commissionForm.getByLabel('Service'), 'Hosted PBX');
    await commissionForm.getByLabel('Commissionable sale amount (ZAR)').fill(saleAmount);
    await commissionForm.getByLabel('Description').fill(description);
  };

  try {
    await page.goto(`${baseUrl}/admin/commissions`, { waitUntil: 'load', timeout: 30_000 });
    await page.getByRole('heading', { name: 'Commissions', exact: true }).waitFor({ state: 'visible' });
    await fillCommission('Refresh retry browser test');
    await page.getByRole('button', { name: 'Add commission', exact: true }).click();
    await page.getByRole('alert').waitFor({ state: 'visible' });

    const storedAttempt = await page.evaluate(() => localStorage.getItem('ipt-one:admin:commission-save-attempt'));
    assert.ok(storedAttempt);
    const savedReference = JSON.parse(storedAttempt) as { fingerprint: string; idempotencyKey: string };
    assert.deepEqual(Object.keys(savedReference).sort(), ['fingerprint', 'idempotencyKey']);
    assert.equal(storedAttempt.includes('Refresh retry browser test'), false);
    assert.equal(storedAttempt.includes('1000'), false);

    await page.reload({ waitUntil: 'load' });
    await page.getByRole('heading', { name: 'Commissions', exact: true }).waitFor({ state: 'visible' });
    await fillCommission('Refresh retry browser test');
    await page.getByRole('button', { name: 'Add commission', exact: true }).click();
    await page.getByRole('status').getByText('This commission was already saved. No duplicate was added. Reference: #27.', { exact: true })
      .waitFor({ state: 'visible' });

    const commissionRequests = requests.filter((request) => request.path === '/api/admin/commissions' && request.method === 'POST');
    assert.equal(commissionRequests.length, 2);
    assert.equal(commissionRequests[0].body?.idempotencyKey, savedReference.idempotencyKey);
    assert.equal(commissionRequests[1].body?.idempotencyKey, savedReference.idempotencyKey);
    assert.equal(await page.evaluate(() => localStorage.getItem('ipt-one:admin:commission-save-attempt')), null);

    await fillCommission('Different commission after retry', '1200');
    await page.getByRole('button', { name: 'Add commission', exact: true }).click();
    await page.getByRole('status').getByText('Commission added to the referral account. Reference: #28.', { exact: true })
      .waitFor({ state: 'visible' });
    const updatedCommissionRequests = requests.filter((request) => request.path === '/api/admin/commissions' && request.method === 'POST');
    assert.equal(updatedCommissionRequests.length, 3);
    assert.notEqual(updatedCommissionRequests[2].body?.idempotencyKey, savedReference.idempotencyKey);
    assert.equal(await page.evaluate(() => localStorage.getItem('ipt-one:admin:commission-save-attempt')), null);
  } finally {
    await page.close();
  }
});

test('admin commission ledger shows references at narrow widths', { timeout: 45_000 }, async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const requests: { path: string; method: string; body?: Record<string, unknown> }[] = [];
  await installApiMocks(page, adminUser, requests, profile, [{
    id: 27,
    profile_id: 1,
    amount_cents: 5000,
    currency: 'ZAR',
    description: 'Narrow-screen reference check',
    status: 'pending',
    created_at: '2026-01-01T00:00:00.000Z',
    paid_at: null,
  }]);

  try {
    await page.goto(`${baseUrl}/admin/commissions`, { waitUntil: 'load', timeout: 30_000 });
    const ledgerRow = page.getByRole('row').filter({ hasText: 'Narrow-screen reference check' });
    const visibleMobileReference = ledgerRow.getByText('Ref: #27', { exact: true });
    await visibleMobileReference.scrollIntoViewIfNeeded();
    assert.equal(await visibleMobileReference.isVisible(), true);
    const referenceBounds = await visibleMobileReference.boundingBox();
    assert.ok(referenceBounds && referenceBounds.x >= 0 && referenceBounds.x < 390);
    await ledgerRow.getByText('Reference: #27', { exact: true }).waitFor({ state: 'attached' });
  } finally {
    await page.close();
  }
});

test('affiliate dashboard profile, link, and bank forms submit their values', { timeout: 60_000 }, async () => {
  const page = await browser.newPage();
  const requests: { path: string; method: string; body?: Record<string, unknown> }[] = [];
  await installApiMocks(page, affiliateUser, requests);

  try {
    await page.addInitScript({
      content: "Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (value) => { window.sessionStorage.setItem('copiedReferralLink', value); return Promise.resolve(); } } });",
    });
    await page.goto(`${baseUrl}/referral/dashboard`, { waitUntil: 'load', timeout: 30_000 });
    await page.getByRole('heading', { name: 'Welcome, Browser Affiliate', exact: true }).waitFor({ state: 'visible' });
    const forms = page.locator('form');
    assert.equal(await forms.count(), 3);

    const profileForm = forms.nth(0);
    assert.equal(await profileForm.getByRole('heading', { name: 'Referral profile', exact: true }).count(), 1);
    const landingForm = forms.nth(1);
    const landingSelect = landingForm.locator('select');
    const landingLabel = (await landingSelect.locator('option').nth(1).innerText()).trim();
    const landingPath = await chooseNativeOptionByLabel(landingSelect, landingLabel);
    await landingForm.getByRole('button', { name: 'Save landing page', exact: true }).click();
    await page.getByRole('status').getByText('Referral link destination saved. Your tracking code is unchanged.', { exact: true })
      .waitFor({ state: 'visible' });
    const referralLink = await page.getByRole('textbox', { name: 'Referral link', exact: true }).inputValue();
    assert.ok(referralLink.startsWith(`https://iptone.co.za${landingPath}?ref=`));
    const destinationLinks = page.getByRole('textbox', { name: /^Referral link: / });
    assert.equal(await destinationLinks.count(), affiliateLandingPages.length);
    for (const destination of affiliateLandingPages) {
      assert.equal(
        await page.getByRole('textbox', { name: `Referral link: ${destination.label}` }).inputValue(),
        affiliateTrackedUrl(destination.path, profile.referral_code),
      );
    }
    for (const destination of affiliateLandingPages) {
      await page.getByRole('button', { name: `Copy ${destination.label} link`, exact: true }).click();
      assert.equal(
        await page.evaluate(() => window.sessionStorage.getItem('copiedReferralLink')),
        affiliateTrackedUrl(destination.path, profile.referral_code),
      );
      await page.getByRole('status').getByText(`${destination.label} referral link copied.`, { exact: true }).waitFor({ state: 'visible' });
    }

    await profileForm.getByLabel('Full name').fill('Updated Browser Affiliate');
    await profileForm.getByLabel('Business name').fill('Updated Test Co');
    await profileForm.getByLabel('WhatsApp number').fill('0105550111');
    await profileForm.getByRole('button', { name: 'Save profile', exact: true }).click();
    await page.getByRole('status').getByText('Your profile has been saved.', { exact: true }).waitFor({ state: 'visible' });

    const bankForm = forms.nth(2);
    await bankForm.getByLabel('Account holder').fill('Test Account Holder');
    await bankForm.getByLabel('Bank name').fill('Test Bank');
    await bankForm.getByLabel('Branch code').fill('123456');
    await bankForm.getByLabel('Account type').fill('Cheque');
    await bankForm.getByLabel('Account number').fill('0001234567');
    await bankForm.getByRole('button', { name: 'Save bank details', exact: true }).click();
    await page.getByRole('status').getByText('Your payout details have been saved securely.', { exact: true })
      .waitFor({ state: 'visible' });

    const destinationLinksHeading = page.getByRole('heading', { name: 'Links for every destination', exact: true });
    assert.equal(await destinationLinksHeading.count(), 1);
    assert.ok(await destinationLinksHeading.evaluate((node) => {
      const commissionHeading = [...document.querySelectorAll('h2')].find((heading) => heading.textContent?.trim() === 'Commission history');
      return Boolean(commissionHeading && (commissionHeading.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING));
    }));

    assert.deepEqual(requests.find((request) => request.path === '/api/referrals/me/landing-page')?.body, { landingPath });
    assert.deepEqual(requests.find((request) => request.path === '/api/referrals/me/profile')?.body, {
      displayName: 'Updated Browser Affiliate',
      companyName: 'Updated Test Co',
      phone: '0105550111',
    });
    assert.deepEqual(requests.find((request) => request.path === '/api/referrals/me/bank-details')?.body, {
      accountHolder: 'Test Account Holder',
      bankName: 'Test Bank',
      branchCode: '123456',
      accountType: 'Cheque',
      accountNumber: '0001234567',
    });
  } finally {
    await page.close();
  }
});

test('affiliate dashboard can log out manually', { timeout: 30_000 }, async () => {
  const page = await browser.newPage();
  const requests: { path: string; method: string; body?: Record<string, unknown> }[] = [];
  await installApiMocks(page, affiliateUser, requests);

  try {
    await page.goto(`${baseUrl}/referral/dashboard`, { waitUntil: 'load', timeout: 30_000 });
    await page.getByRole('heading', { name: 'Welcome, Browser Affiliate', exact: true }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Log out', exact: true }).click();
    await page.waitForURL((url) => url.pathname === '/sign-in');
    await page.getByRole('heading', { name: 'Sign in', exact: true }).waitFor({ state: 'visible' });
    assert.ok(requests.some((request) => request.path === '/api/auth/logout' && request.method === 'POST'));
  } finally {
    await page.close();
  }
});

test('affiliate dashboard logs out after 10 idle minutes and resets after activity', { timeout: 45_000 }, async () => {
  const page = await browser.newPage();
  const requests: { path: string; method: string; body?: Record<string, unknown> }[] = [];
  await page.clock.install({ time: new Date('2026-12-08T12:00:00.000Z') });
  await installApiMocks(page, affiliateUser, requests);

  try {
    await page.goto(`${baseUrl}/referral/dashboard`, { waitUntil: 'load', timeout: 30_000 });
    await page.getByRole('heading', { name: 'Welcome, Browser Affiliate', exact: true }).waitFor({ state: 'visible' });
    await page.clock.fastForward(9 * 60 * 1000);
    await page.mouse.move(180, 160);
    await page.clock.fastForward(9 * 60 * 1000);
    await page.getByRole('heading', { name: 'Welcome, Browser Affiliate', exact: true }).waitFor({ state: 'visible' });
    await page.clock.fastForward(60 * 1000);
    await page.waitForURL((url) => url.pathname === '/sign-in');
    await page.getByRole('status').getByText('You were logged out after 10 minutes of inactivity.', { exact: true })
      .waitFor({ state: 'visible' });
    assert.ok(requests.some((request) => request.path === '/api/auth/logout' && request.method === 'POST'));
  } finally {
    await page.close();
  }
});

test('paused affiliate dashboard warns that destination links do not track activity', { timeout: 30_000 }, async () => {
  const page = await browser.newPage();
  const requests: { path: string; method: string; body?: Record<string, unknown> }[] = [];
  await installApiMocks(page, affiliateUser, requests, { ...profile, is_active: false });

  try {
    await page.goto(`${baseUrl}/referral/dashboard`, { waitUntil: 'load', timeout: 30_000 });
    await page.getByRole('heading', { name: 'Welcome, Browser Affiliate', exact: true }).waitFor({ state: 'visible' });
    await page.getByText(/Links below will not record clicks or enquiries, and no referral credit will be earned/).waitFor({ state: 'visible' });
    assert.equal(await page.getByRole('textbox', { name: /^Referral link: / }).count(), affiliateLandingPages.length);
    assert.equal(
      await page.getByRole('textbox', { name: 'Referral link: Home page' }).inputValue(),
      affiliateTrackedUrl('/', profile.referral_code),
    );
  } finally {
    await page.close();
  }
});

test('admin commission, SMTP, template, profile, and password forms submit safely', { timeout: 60_000 }, async () => {
  const page = await browser.newPage();
  const requests: { path: string; method: string; body?: Record<string, unknown> }[] = [];
  await installApiMocks(page, adminUser, requests);

  try {
    await page.goto(`${baseUrl}/admin`, { waitUntil: 'load', timeout: 30_000 });
    await page.getByRole('heading', { name: 'Admin Dashboard', exact: true }).waitFor({ state: 'visible' });
    assert.equal(new URL(page.url()).pathname, '/admin');
    await page.goto(`${baseUrl}/admin/affiliate-dashboard`, { waitUntil: 'load', timeout: 30_000 });
    await page.waitForURL((url) => url.pathname === '/admin');

    await page.goto(`${baseUrl}/admin/commissions`, { waitUntil: 'load', timeout: 30_000 });
    await page.getByRole('heading', { name: 'Commissions', exact: true }).waitFor({ state: 'visible' });

    const commissionForm = page.locator('form').nth(0);
    const referralPartner = commissionForm.getByLabel('Referral partner');
    await chooseNativeOptionByLabel(referralPartner, (await referralPartner.locator('option').nth(1).innerText()).trim());
    await chooseNativeOptionByLabel(commissionForm.getByLabel('Service'), 'Hosted PBX');
    await commissionForm.getByLabel('Commissionable sale amount (ZAR)').fill('1000');
    await page.getByText('Affiliate-wide fallback rate:', { exact: false }).waitFor({ state: 'visible' });
    await commissionForm.getByLabel('Description').fill('Browser test sale commission');
    await commissionForm.getByRole('button', { name: 'Add commission', exact: true }).click();
    await page.getByRole('status').getByText('Commission added to the referral account.', { exact: true }).waitFor({ state: 'visible' });

    const trackedProfile = page.getByLabel('Referral profile').first();
    await chooseNativeOptionByLabel(trackedProfile, 'Browser Affiliate · IPT-BROWSER-001');
    const linksTable = page.getByRole('heading', { name: 'Tracked links for every page' }).locator('..').getByRole('table');
    assert.equal(await linksTable.getByRole('row').count(), affiliateLandingPages.length + 1);
    for (const destination of affiliateLandingPages) {
      assert.equal(
        await page.getByRole('textbox', { name: `Tracked link: ${destination.label}` }).inputValue(),
        affiliateTrackedUrl(destination.path, 'IPT-BROWSER-001'),
      );
    }

    const serviceSettingsProfile = page.getByLabel('Referral profile').nth(1);
    await chooseNativeOptionByLabel(serviceSettingsProfile, 'Browser Affiliate');
    const serviceSettingsForm = page.getByRole('heading', { name: 'Service commission rates' }).locator('..').locator('form');
    await chooseNativeOptionByLabel(serviceSettingsForm.getByLabel('Service'), 'Hosted PBX');
    await serviceSettingsForm.getByLabel('Commission rate (%)').fill('7.5');
    await serviceSettingsForm.getByRole('button', { name: 'Save service rate', exact: true }).click();
    await page.getByRole('status').getByText('Hosted PBX rate saved for Browser Affiliate.', { exact: true }).waitFor({ state: 'visible' });
    await page.getByRole('row').filter({ hasText: 'Hosted PBX' }).getByText('7.50%', { exact: true }).waitFor({ state: 'visible' });
    await chooseNativeOptionByLabel(commissionForm.getByLabel('Service'), 'Hosted PBX');
    await chooseNativeOptionByLabel(commissionForm.getByLabel('Referral partner'), 'Browser Affiliate · IPT-BROWSER-001 · 5.00%');
    await commissionForm.getByLabel('Commissionable sale amount (ZAR)').fill('1000');
    await page.getByText('Service-specific rate:', { exact: false }).waitFor({ state: 'visible' });
    await page.getByRole('row').filter({ hasText: 'Hosted PBX' }).getByRole('button', { name: 'Remove override', exact: true }).click();
    await page.getByRole('status').getByText('Hosted PBX now uses the affiliate-wide fallback rate.', { exact: true }).waitFor({ state: 'visible' });
    await page.getByText('Affiliate-wide fallback rate:', { exact: false }).waitFor({ state: 'visible' });

    await page.goto(`${baseUrl}/admin/smtp-settings`, { waitUntil: 'load', timeout: 30_000 });
    await page.getByRole('heading', { name: 'SMTP Settings', exact: true }).waitFor({ state: 'visible' });
    const smtpForm = page.locator('form').first();
    await smtpForm.getByLabel('SMTP server').fill('smtp.example.test');
    await smtpForm.getByRole('spinbutton', { name: 'Port', exact: true }).fill('465');
    const securitySelect = smtpForm.locator('select');
    await chooseNativeOptionByLabel(securitySelect, 'TLS/SSL (commonly port 465)');
    await smtpForm.getByLabel('SMTP username').fill('affiliate@example.test');
    await smtpForm.getByLabel('Sender email address').fill('affiliate@example.test');
    await smtpForm.locator('input[type="password"]').fill('browser-only-test-password');
    await smtpForm.getByLabel('Submission recipient email addresses').fill('info@iptone.co.za\nadmin@iptone.co.za');
    await smtpForm.getByRole('button', { name: 'Save SMTP settings', exact: true }).click();
    await page.getByRole('status').getByText('SMTP settings and submission recipients saved securely. Test the connection before relying on email delivery.', { exact: true })
      .waitFor({ state: 'visible' });

    await page.goto(`${baseUrl}/admin/affiliate-emails`, { waitUntil: 'load', timeout: 30_000 });
    await page.getByRole('heading', { name: 'Affiliate Emails', exact: true }).waitFor({ state: 'visible' });
    await page.getByRole('heading', { name: 'Email preview', exact: true }).waitFor({ state: 'visible' });
    const savedTemplateSelect = page.getByLabel('Saved template');
    await savedTemplateSelect.click();
    const savedTemplateMenu = page.getByRole('listbox').last();
    await savedTemplateMenu.waitFor({ state: 'visible' });
    await savedTemplateMenu.getByRole('option', { name: 'New template', exact: true }).click();
    await savedTemplateMenu.waitFor({ state: 'hidden' });
    const templateForm = page.locator('form').first();
    await templateForm.getByLabel('Template name').fill('Browser test welcome');
    await templateForm.getByLabel('Email subject').fill('Welcome {{first_name}}');
    await templateForm.getByLabel('HTML email body').fill('<p>Welcome {{first_name}}</p>');
    await page.frameLocator('iframe[title="Affiliate email preview"]').getByText('Welcome Alex', { exact: true })
      .waitFor({ state: 'visible' });
    await page.getByLabel('Send test email to').fill('affiliate-test@example.test');
    await page.getByRole('button', { name: 'Send test email', exact: true }).click();
    await page.getByRole('status').getByText('Test email sent to affiliate-test@example.test.', { exact: true })
      .waitFor({ state: 'visible' });
    await templateForm.getByLabel('Template is active').check();
    await templateForm.getByLabel('Send this template on affiliate sign-up').check();
    await templateForm.getByLabel('Send this template when an admin approves an affiliate').check();
    await templateForm.getByRole('button', { name: 'Create template', exact: true }).click();
    await page.getByRole('status').getByText('Email template created.', { exact: true }).waitFor({ state: 'visible' });

    await page.goto(`${baseUrl}/admin/order-emails`, { waitUntil: 'load', timeout: 30_000 });
    await page.getByRole('heading', { name: 'Order email templates', exact: true }).waitFor({ state: 'visible' });
    const orderFormSelect = page.getByLabel('Order form');
    await orderFormSelect.click();
    const orderFormMenu = page.getByRole('listbox').last();
    await orderFormMenu.waitFor({ state: 'visible' });
    const firstOrderForm = orderFormMenu.getByRole('option').first();
    const firstOrderFormLabel = (await firstOrderForm.innerText()).trim();
    await firstOrderForm.click();
    await orderFormMenu.waitFor({ state: 'hidden' });
    assert.ok((await orderFormSelect.inputValue()).length > 0, `selected ${firstOrderFormLabel}`);
    await page.getByRole('button', { name: 'Customer', exact: true }).click();
    const customerPreview = page.frameLocator('iframe[title$="customer email preview"]');
    await customerPreview.getByText('Complete your service application', { exact: true }).waitFor({ state: 'visible' });
    await customerPreview.getByText('IPT-2026-000006', { exact: true }).waitFor({ state: 'visible' });
    assert.equal(await customerPreview.getByText('We still require some additional information from you:', { exact: true }).count(), 0);
    await page.getByLabel('Send test email to').fill('test-inbox@example.test');
    await page.getByRole('button', { name: 'Send test email', exact: true }).click();
    await page.getByRole('status').getByText('Test email sent to test-inbox@example.test.', { exact: true })
      .waitFor({ state: 'visible' });
    const testEmailRequest = requests.find((request) => request.path.includes('/order-emails/') && request.path.endsWith('/test') && request.method === 'POST');
    assert.equal(testEmailRequest?.body?.to, 'test-inbox@example.test');
    assert.ok(typeof testEmailRequest?.body?.htmlBody === 'string');

    await page.goto(`${baseUrl}/admin/profiles`, { waitUntil: 'load', timeout: 30_000 });
    await page.getByRole('heading', { name: 'Referral Profiles', exact: true }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Manage', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Manage referral profile' });
    await dialog.waitFor({ state: 'visible' });
    const profileForm = dialog.locator('form').nth(0);
    await profileForm.getByLabel('Commission rate (%)').fill('7.5');
    await profileForm.getByRole('button', { name: 'Save profile', exact: true }).click();
    await page.getByRole('status').getByText('Referral profile updated.', { exact: true }).waitFor({ state: 'visible' });

    await page.getByRole('button', { name: 'Manage', exact: true }).click();
    const passwordDialog = page.getByRole('dialog', { name: 'Manage referral profile' });
    const passwordForm = passwordDialog.locator('form').nth(1);
    await passwordForm.locator('input[type="password"]').nth(0).fill('NewBrowserPass123!');
    await passwordForm.locator('input[type="password"]').nth(1).fill('NewBrowserPass123!');
    await passwordForm.getByRole('button', { name: 'Change password', exact: true }).click();
    await passwordDialog.getByRole('status').getByText('Password changed. All active sessions were signed out; share the new password securely.', { exact: true })
      .waitFor({ state: 'visible' });

    const commissionRequest = requests.find((request) => request.path === '/api/admin/commissions' && request.method === 'POST');
    assert.equal(commissionRequest?.body?.profileId, 1);
    assert.equal(commissionRequest?.body?.servicePath, '/services/hosted-pbx');
    assert.equal(commissionRequest?.body?.saleAmount, '1000');
    assert.equal(commissionRequest?.body?.description, 'Browser test sale commission');
    const serviceRateRequest = requests.find((request) => request.path === '/api/admin/referrals/1/service-rates' && request.method === 'PUT');
    assert.deepEqual(serviceRateRequest?.body, { servicePath: '/services/hosted-pbx', commissionPercent: '7.5' });
    const removeServiceRateRequest = requests.find((request) => request.path === '/api/admin/referrals/1/service-rates' && request.method === 'PUT' && request.body?.commissionPercent === null);
    assert.equal(removeServiceRateRequest?.body?.servicePath, '/services/hosted-pbx');
    const smtpRequest = requests.find((request) => request.path === '/api/admin/smtp-settings' && request.method === 'PUT');
    assert.equal(smtpRequest?.body?.secure, true);
    assert.equal(smtpRequest?.body?.port, 465);
    assert.equal(smtpRequest?.body?.password, 'browser-only-test-password');
    assert.deepEqual(smtpRequest?.body?.submissionRecipients, ['info@iptone.co.za', 'admin@iptone.co.za']);
    const templateRequest = requests.find((request) => request.path === '/api/admin/email-templates' && request.method === 'POST');
    assert.equal(templateRequest?.body?.htmlBody, '<p>Welcome {{first_name}}</p>');
    assert.equal(templateRequest?.body?.sendOnSignup, true);
    assert.equal(templateRequest?.body?.sendOnApproval, true);
    const affiliateTestEmailRequest = requests.find((request) => request.path === '/api/admin/email-templates/test' && request.method === 'POST');
    assert.equal(affiliateTestEmailRequest?.body?.to, 'affiliate-test@example.test');
    assert.equal(affiliateTestEmailRequest?.body?.htmlBody, '<p>Welcome {{first_name}}</p>');
    const profileRequest = requests.find((request) => request.path === '/api/admin/referrals/1' && request.method === 'PATCH');
    assert.equal(profileRequest?.body?.commissionPercent, '7.5');
    const passwordRequest = requests.find((request) => request.path === '/api/admin/referrals/1/password' && request.method === 'POST');
    assert.equal(passwordRequest?.body?.password, 'NewBrowserPass123!');
  } finally {
    await page.close();
  }
});

test('admin commission history displays pre-reason entries without an empty reason label', { timeout: 30_000 }, async () => {
  const page = await browser.newPage();
  const requests: { path: string; method: string; body?: Record<string, unknown> }[] = [];
  const changedAt = '2026-10-12T08:45:00.000Z';
  await installApiMocks(page, adminUser, requests, profile, [{
    id: 42,
    profile_id: 1,
    amount_cents: 1234,
    currency: 'ZAR',
    description: 'Legacy commission',
    status: 'approved',
    created_at: '2026-10-10T08:00:00.000Z',
    paid_at: null,
  }], undefined, [{
    id: 17,
    commission_id: 42,
    previous_status: 'pending',
    new_status: 'approved',
    changed_by: 'legacy-admin',
    changed_by_email: 'legacy-admin@example.test',
    changed_at: changedAt,
    reason: null,
  }]);

  try {
    await page.goto(`${baseUrl}/admin/commissions`, { waitUntil: 'load', timeout: 30_000 });
    const commissionRow = page.getByRole('row').filter({ hasText: 'Legacy commission' });
    await commissionRow.getByText('approved', { exact: true }).waitFor({ state: 'visible' });
    await commissionRow.getByRole('button', { name: 'View history', exact: true }).click();

    await page.getByText('Update #17: pending → approved', { exact: true }).waitFor({ state: 'visible' });
    await page.getByText('by legacy-admin@example.test', { exact: true }).waitFor({ state: 'visible' });
    const changedAtLabel = page.locator(`time[datetime="${changedAt}"]`);
    assert.equal(await changedAtLabel.count(), 1);
    await changedAtLabel.waitFor({ state: 'visible' });
    assert.equal(await page.getByText('Reason:', { exact: true }).count(), 0);
  } finally {
    await page.close();
  }
});

test('admins confirm before marking a commission paid', { timeout: 30_000 }, async () => {
  const page = await browser.newPage();
  const requests: { path: string; method: string; body?: Record<string, unknown> }[] = [];
  await installApiMocks(page, adminUser, requests, profile, [{
    id: 21,
    profile_id: 1,
    amount_cents: 1234,
    currency: 'ZAR',
    description: 'Referral commission',
    status: 'approved',
    created_at: '2026-11-24T09:00:00.000Z',
    paid_at: null,
  }]);

  try {
    await page.goto(`${baseUrl}/admin/commissions`, { waitUntil: 'load', timeout: 30_000 });
    const commissionRow = page.getByRole('row').filter({ hasText: 'Referral commission' });
    await commissionRow.getByText('approved', { exact: true }).waitFor({ state: 'visible' });

    page.once('dialog', async (dialog) => {
      assert.match(dialog.message(), /Mark R.*12,34 for Browser Affiliate as paid/i);
      await dialog.dismiss();
    });
    await commissionRow.getByRole('button', { name: 'Mark paid', exact: true }).click();
    await commissionRow.getByText('approved', { exact: true }).waitFor({ state: 'visible' });
    assert.equal(requests.some((request) => request.path === '/api/admin/commissions/21' && request.method === 'PATCH'), false);

    await page.goto(`${baseUrl}/admin`, { waitUntil: 'load', timeout: 30_000 });
    const paidTotal = page.getByText('Paid commissions', { exact: true }).locator('..').getByText(/0,00/);
    await paidTotal.waitFor({ state: 'visible' });

    await page.goto(`${baseUrl}/admin/commissions`, { waitUntil: 'load', timeout: 30_000 });
    const refreshedCommissionRow = page.getByRole('row').filter({ hasText: 'Referral commission' });
    await refreshedCommissionRow.getByLabel('Reason for commission #21 status update').fill('Paid after bank confirmation.');
    page.once('dialog', async (dialog) => {
      assert.match(dialog.message(), /Mark R.*12,34 for Browser Affiliate as paid/i);
      await dialog.accept();
    });
    await refreshedCommissionRow.getByRole('button', { name: 'Mark paid', exact: true }).click();
    await page.getByRole('status').getByText('Commission marked paid.', { exact: true }).waitFor({ state: 'visible' });
    await refreshedCommissionRow.getByText('paid', { exact: true }).waitFor({ state: 'visible' });
    assert.equal(requests.filter((request) => request.path === '/api/admin/commissions/21' && request.method === 'PATCH').length, 1);
    assert.equal(
      requests.find((request) => request.path === '/api/admin/commissions/21' && request.method === 'PATCH')?.body?.reason,
      'Paid after bank confirmation.',
    );
    await refreshedCommissionRow.getByRole('button', { name: 'View history', exact: true }).click();
    await page.getByText('Reason: Paid after bank confirmation.', { exact: true }).waitFor({ state: 'visible' });

    await page.goto(`${baseUrl}/admin`, { waitUntil: 'load', timeout: 30_000 });
    const updatedPaidTotal = page.getByText('Paid commissions', { exact: true }).locator('..');
    await updatedPaidTotal.getByText(/12,34/).waitFor({ state: 'visible' });

    await page.goto(`${baseUrl}/admin/commissions`, { waitUntil: 'load', timeout: 30_000 });
    const paidCommissionRow = page.getByRole('row').filter({ hasText: 'Referral commission' });
    await paidCommissionRow.getByLabel('Reason for commission #21 status update').fill('Payment reversed by the bank.');
    await paidCommissionRow.getByRole('button', { name: 'Mark pending', exact: true }).click();
    await page.getByRole('status').getByText('Commission marked pending.', { exact: true }).waitFor({ state: 'visible' });
    await paidCommissionRow.getByText('pending', { exact: true }).waitFor({ state: 'visible' });
    await paidCommissionRow.getByRole('button', { name: 'View history', exact: true }).click();
    await page.getByText('paid → pending', { exact: false }).waitFor({ state: 'visible' });
    await page.getByText('Reason: Payment reversed by the bank.', { exact: true }).waitFor({ state: 'visible' });
    assert.equal(
      requests.find((request) => request.path === '/api/admin/commissions/21' && request.method === 'PATCH' && request.body?.status === 'pending')?.body?.reason,
      'Payment reversed by the bank.',
    );

    await page.goto(`${baseUrl}/admin`, { waitUntil: 'load', timeout: 30_000 });
    const reversedPaidTotal = page.getByText('Paid commissions', { exact: true }).locator('..');
    await reversedPaidTotal.getByText(/0,00/).waitFor({ state: 'visible' });
    const reversedOutstandingTotal = page.getByText('Outstanding commissions', { exact: true }).locator('..');
    await reversedOutstandingTotal.getByText(/12,34/).waitFor({ state: 'visible' });
  } finally {
    await page.close();
  }
});

test('commission reasons and saved history remain usable on a phone viewport', { timeout: 60_000 }, async () => {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  const requests: { path: string; method: string; body?: Record<string, unknown> }[] = [];
  await installApiMocks(page, adminUser, requests, profile, [{
    id: 21,
    profile_id: 1,
    amount_cents: 1234,
    currency: 'ZAR',
    description: 'Referral commission',
    status: 'approved',
    created_at: '2026-11-24T09:00:00.000Z',
    paid_at: null,
  }]);

  try {
    await page.goto(`${baseUrl}/admin/commissions`, { waitUntil: 'load', timeout: 30_000 });
    assert.equal(await page.evaluate(() => window.innerWidth), 390);
    const commissionRow = page.getByRole('row').filter({ hasText: 'Referral commission' });
    const ledger = page.locator('section').filter({
      has: page.getByRole('heading', { name: 'Commission ledger', exact: true }),
    });
    const tableScroller = ledger.locator('div.overflow-x-auto').last();
    const scrollerDimensions = await tableScroller.evaluate((element) => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
    }));
    assert.ok(scrollerDimensions.scrollWidth > scrollerDimensions.clientWidth, 'the commission table should scroll horizontally on a phone');
    await tableScroller.evaluate((element) => {
      element.scrollLeft = element.scrollWidth;
    });

    const reason = 'Paid after phone review; receipt confirmed.';
    const reasonField = commissionRow.getByLabel('Reason for commission #21 status update');
    await reasonField.scrollIntoViewIfNeeded();
    const reasonFieldBox = await reasonField.boundingBox();
    assert.ok(reasonFieldBox && reasonFieldBox.x >= 0 && reasonFieldBox.x + reasonFieldBox.width <= 390, 'the reason field should be reachable within the phone viewport');
    await reasonField.fill(reason);

    const markPaidButton = commissionRow.getByRole('button', { name: 'Mark paid', exact: true });
    await markPaidButton.scrollIntoViewIfNeeded();
    const statusButtonBox = await markPaidButton.boundingBox();
    assert.ok(statusButtonBox && statusButtonBox.x >= 0 && statusButtonBox.x + statusButtonBox.width <= 390, 'the status action should be reachable within the phone viewport');
    page.once('dialog', async (dialog) => {
      await dialog.accept();
    });
    await markPaidButton.click();
    await page.getByRole('status').getByText('Commission marked paid.', { exact: true }).waitFor({ state: 'visible' });

    const statusRequest = requests.find((request) => request.path === '/api/admin/commissions/21' && request.method === 'PATCH');
    assert.equal(statusRequest?.body?.reason, reason);
    const historyButton = commissionRow.getByRole('button', { name: 'View history', exact: true });
    await historyButton.scrollIntoViewIfNeeded();
    await historyButton.click();
    assert.equal(await tableScroller.evaluate((element) => element.scrollLeft), 0, 'opening history on a phone should bring the expanded details back into view');
    const reasonText = page.getByText(`Reason: ${reason}`, { exact: true });
    await reasonText.scrollIntoViewIfNeeded();
    await reasonText.waitFor({ state: 'visible' });

    const reasonLayout = await reasonText.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const historyEntry = element.parentElement;
      const metadataBottom = historyEntry
        ? Math.max(...Array.from(historyEntry.querySelectorAll(':scope > span, :scope > time'), (child) => child.getBoundingClientRect().bottom))
        : Number.NEGATIVE_INFINITY;
      return {
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
        metadataBottom,
      };
    });
    assert.ok(reasonLayout.left >= 0 && reasonLayout.right <= 390, 'the saved reason should fit within the visible phone area');
    assert.ok(reasonLayout.top >= reasonLayout.metadataBottom, 'the saved reason should not overlap its status and author details');
    assert.ok(reasonLayout.scrollWidth <= reasonLayout.clientWidth + 1, 'the saved reason text should not be clipped');
  } finally {
    await page.close();
  }
});

test('admin submissions page can delete enquiries, orders, and affiliate submission logs', { timeout: 60_000 }, async () => {
  const page = await browser.newPage();
  const requests: { path: string; method: string; body?: Record<string, unknown> }[] = [];
  await installApiMocks(page, adminUser, requests);

  try {
    await page.goto(`${baseUrl}/admin/submissions`, { waitUntil: 'load', timeout: 30_000 });
    await page.getByRole('heading', { name: 'Form Submissions', exact: true }).waitFor({ state: 'visible' });
    await page.locator('tbody').getByText('New Contact Enquiry', { exact: true }).waitFor({ state: 'visible' });
    await page.locator('tbody').getByText('Number Porting Order', { exact: true }).waitFor({ state: 'visible' });
    await page.locator('tbody').getByText('Affiliate Sign-up', { exact: true }).waitFor({ state: 'visible' });
    await page.locator('tbody').getByText('Email pending', { exact: true }).waitFor({ state: 'visible' });
    await page.getByText(/Admins can permanently delete any record here/).waitFor({ state: 'visible' });
    for (const name of ['New Contact Enquiry', 'Number Porting Order', 'Affiliate Sign-up']) {
      await page.getByRole('button', { name: `Delete submission: ${name}`, exact: true }).waitFor({ state: 'visible' });
    }

    let orderConfirmation = '';
    page.once('dialog', async (dialog) => {
      orderConfirmation = dialog.message();
      await dialog.accept();
    });
    await page.getByRole('button', { name: 'Delete submission: Number Porting Order', exact: true }).click();
    await page.locator('tbody').getByText('Number Porting Order', { exact: true }).waitFor({ state: 'hidden' });
    assert.match(orderConfirmation, /cannot be undone/);
    assert.match(orderConfirmation, /does not delete sent emails/);
    assert.match(orderConfirmation, /cancel an order/);

    await page.getByRole('button', { name: 'View submission: New Contact Enquiry', exact: true }).click();
    await page.getByRole('dialog').getByText('Please call me.', { exact: true }).waitFor({ state: 'visible' });
    await page.getByRole('dialog').getByText('Record type: Website enquiry · Delivery: Email pending', { exact: true }).waitFor({ state: 'visible' });
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('dialog').getByRole('button', { name: 'Delete submission: New Contact Enquiry', exact: true }).click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Delete submission: Affiliate Sign-up', exact: true }).click();
    await page.getByText('No submissions found.', { exact: true }).waitFor({ state: 'visible' });
    assert.ok(requests.some((request) => request.path === '/api/admin/form-submissions' && request.method === 'GET'));
    for (const id of [1, 2, 3]) {
      assert.ok(requests.some((request) => request.path === `/api/admin/form-submissions/${id}` && request.method === 'DELETE'));
    }
  } finally {
    await page.close();
  }
});

test('admin submissions page can select and bulk delete records', { timeout: 60_000 }, async () => {
  const page = await browser.newPage();
  const requests: { path: string; method: string; body?: Record<string, unknown> }[] = [];
  await installApiMocks(page, adminUser, requests);

  try {
    await page.goto(`${baseUrl}/admin/submissions`, { waitUntil: 'load', timeout: 30_000 });
    await page.getByRole('heading', { name: 'Form Submissions', exact: true }).waitFor({ state: 'visible' });
    await page.getByRole('checkbox', { name: 'Select submission: New Contact Enquiry (#1)' }).check();
    await page.getByRole('checkbox', { name: 'Select submission: Number Porting Order (#2)' }).check();

    const bulkDelete = page.getByRole('button', { name: 'Delete selected (2)', exact: true });
    await bulkDelete.waitFor({ state: 'visible' });
    let confirmationMessage = '';
    page.once('dialog', async (dialog) => {
      confirmationMessage = dialog.message();
      await dialog.accept();
    });
    await bulkDelete.click();

    await page.getByRole('status').getByText('Deleted 2 submission records.', { exact: true }).waitFor({ state: 'visible' });
    await page.locator('tbody').getByText('New Contact Enquiry', { exact: true }).waitFor({ state: 'hidden' });
    await page.locator('tbody').getByText('Number Porting Order', { exact: true }).waitFor({ state: 'hidden' });
    await page.locator('tbody').getByText('Affiliate Sign-up', { exact: true }).waitFor({ state: 'visible' });
    assert.match(confirmationMessage, /2 selected submission records/);
    const bulkRequest = requests.find((request) => request.path === '/api/admin/form-submissions/bulk-delete');
    assert.equal(bulkRequest?.method, 'POST');
    assert.deepEqual(bulkRequest?.body, { ids: [1, 2] });
  } finally {
    await page.close();
  }
});
