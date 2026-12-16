import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright-core';
import {
  FORMSPREE_ENDPOINT,
  PBX_SIGNUP_CONFIRMATION_PATH,
} from '../config';

const baseUrl = (process.env.SSR_TEST_BASE_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');
const appOrigin = new URL(baseUrl).origin;
const formSubmissionUrl = new URL(FORMSPREE_ENDPOINT, baseUrl).href;
const formSubmissionRoute = `**${new URL(FORMSPREE_ENDPOINT, baseUrl).pathname}`;

const servicePages = [
  { path: '/services/sip-trunks', heading: 'Business SIP Trunking.', hasForm: false },
  { path: '/services/voip-solutions', heading: 'Enterprise VoIP Solutions.', hasForm: true },
  { path: '/services/landline-numbers', heading: 'Virtual Landline Numbers.', hasForm: true },
  { path: '/services/mobile-cli', heading: 'Mobile CLI Solutions.', hasForm: false },
  { path: '/services/number-rotation', heading: 'MobiCaller and MobiCaller+', hasForm: true },
  { path: '/services/number-porting', heading: 'Number Porting Services.', hasForm: true },
  { path: '/services/call-center', heading: 'Call Center Solutions.', hasForm: false },
  { path: '/services/call-center/bpo', heading: 'BPO and Outsourced Contact Centres.', hasForm: true },
  { path: '/services/call-center-solutions', heading: 'Cloud Call Center Solutions.', hasForm: true },
] as const;

const hostedPbxPages = [
  {
    path: '/services/hosted-pbx/vodia',
    heading: 'Cloud Voice, Built for Business.',
    orderButton: 'Sign Up Now',
    modalId: 'vodia-signup-modal',
  },
  {
    path: '/services/hosted-pbx/ucx',
    heading: 'UCX Hosted PBX.',
    orderButton: /Select Per User/,
    modalId: 'ucx-signup-modal',
  },
  {
    path: '/services/hosted-pbx/yeastar',
    heading: 'Yeastar Hosted PBX.',
    orderButton: /Select Yeastar Enterprise/,
    modalId: 'yeastar-signup-modal',
  },
  {
    path: '/services/hosted-pbx/bicom-pbx',
    heading: 'Enterprise-Grade Unified Communications',
    orderButton: 'Sign Up Now',
    modalId: 'bicom-pbx-signup-modal',
  },
  {
    path: '/services/hosted-pbx/ipt-hosted-extensions',
    heading: 'Business Voice, Perfectly Scaled',
    orderButton: 'Select Plan',
    modalId: 'ipt-hosted-extensions-signup-modal',
  },
] as const;

for (const product of hostedPbxPages) {
  test(`${product.path} order modal uses standard line rental rates`, { timeout: 60_000 }, async () => {
    const page = await openPage(product.path);
    try {
      await page.getByRole('button', { name: product.orderButton }).first().click();
      const modal = page.locator(`#${product.modalId} [role="dialog"]`);
      await modal.waitFor({ state: 'visible' });

      const nativeRentalSelect = modal.locator('select#numberRental');
      if (await nativeRentalSelect.count()) {
        const options = (await nativeRentalSelect.locator('option').allTextContents()).map((option) => option.trim());
        assert.deepEqual(options, [
          'Please select...',
          'Monthly Line Rental - R49 Per Month',
          'Yearly Line Rental - R199 Per Year',
        ]);
        await nativeRentalSelect.selectOption({ label: 'Monthly Line Rental - R49 Per Month' });
      } else {
        const customRentalDropdown = modal.locator('#numberRental');
        await customRentalDropdown.click();
        const listbox = page.getByRole('listbox').last();
        const options = (await listbox.getByRole('option').allTextContents()).map((option) => option.trim());
        assert.deepEqual(options, [
          'Monthly Line Rental - R49 Per Month',
          'Yearly Line Rental - R199 Per Year',
        ]);
        await listbox.getByRole('option', { name: 'Monthly Line Rental - R49 Per Month', exact: true }).click();
      }
      const rentalSummary = modal.getByText(/Number Rental \(1 number\)/).locator('..');
      assert.match(await rentalSummary.innerText(), /R49[,.]00/);

      if (await nativeRentalSelect.count()) {
        await nativeRentalSelect.selectOption({ label: 'Yearly Line Rental - R199 Per Year' });
      } else {
        await chooseCustomOption(page, modal.locator('#numberRental'), 'Yearly Line Rental - R199 Per Year');
      }
      assert.match(await rentalSummary.innerText(), /R199[,.]00/);

      await modal.getByRole('radio', { name: 'Port existing number(s)' }).check();
      await modal.getByLabel('Number to port 1').fill('0105550123');
      await modal.getByRole('button', { name: 'Add a number', exact: true }).click();
      await modal.getByLabel('Number to port 2').fill('0115550124');
      await modal.getByRole('button', { name: 'Add a number', exact: true }).click();
      await modal.getByLabel('Number to port 3').fill('0125550125');
      assert.match(await modal.getByText(/Porting fee \(3 × R150\)/).innerText(), /R450\.00/);
      assert.match(await modal.getByText('Number porting').locator('..').innerText(), /R450[,.]00/);
    } finally {
      await page.close();
    }
  });
}

const lteAndDataSimPages = [
  { path: '/connectivity/lte-5g', heading: 'Wireless Speed, Unleashed.' },
  { path: '/connectivity/data-sim', heading: 'Pure Data, Pure Speed.' },
  { path: '/connectivity/lte-5g/fixed', heading: 'Fixed Wireless for Home & Business.' },
  { path: '/connectivity/lte-5g/mobile', heading: 'Freedom to Roam.' },
  { path: '/connectivity/lte-5g/mtn-fixed', heading: 'Fixed Wireless for Home & Business.' },
  { path: '/connectivity/lte-5g/mtn-mobile', heading: 'Freedom to Roam.' },
  { path: '/connectivity/data-sim/mtn', heading: 'Data That Moves With You.' },
  { path: '/connectivity/lte-5g/telkom-data-sim', heading: 'Your Data. Your Device.' },
  { path: '/connectivity/lte-5g/telkom-one', heading: 'One Plan. Infinite Possibilities.' },
  { path: '/connectivity/lte-5g/vodacom', heading: 'Further Together.' },
] as const;

const noJavaScriptPackageRequests = [
  {
    path: '/connectivity/lte-5g',
    service: 'LTE and 5G',
    package: 'Fixed LTE/5G',
  },
  {
    path: '/connectivity/data-sim',
    service: 'MTN Data SIM',
    package: 'MTN LTE/5G Data SIM',
  },
  {
    path: '/connectivity/lte-5g/mtn-fixed',
    service: 'MTN Fixed LTE/5G',
    package: 'Router package with delivery',
  },
  {
    path: '/connectivity/lte-5g/mtn-mobile',
    service: 'MTN Mobile LTE/5G',
    package: '20GB monthly data',
  },
  {
    path: '/connectivity/data-sim/mtn',
    service: 'MTN Data SIM',
    package: 'MTN 10GB (R149/month)',
  },
  {
    path: '/connectivity/lte-5g/telkom-data-sim',
    service: 'Telkom Data SIM',
    package: 'Telkom 20GB',
  },
  {
    path: '/connectivity/lte-5g/telkom-one',
    service: 'Telkom One',
    package: 'Telkom One Pro (R459.00/month)',
  },
] as const;

const wholesalePbxPages = [
  {
    path: '/partners/wholesale/vodia-multi-tenant',
    heading: "The MSP's Choice for Cloud Voice",
  },
  {
    path: '/partners/wholesale/bicom-multi-tenant',
    heading: 'The Gold Standard for Hosted VoIP',
  },
] as const;

const wholesalePages = [
  {
    path: '/partners/wholesale',
    heading: 'Scale Your Telecoms Empire',
    linkName: 'Explore',
    destination: '/partners/wholesale/voice-rates',
    destinationHeading: 'Wholesale Voice Termination Rates',
  },
  {
    path: '/partners/wholesale/billing-platform',
    heading: 'The Engine Room of Your VoIP Business',
    linkName: 'Wholesale',
    destination: '/partners/wholesale',
    destinationHeading: 'Scale Your Telecoms Empire',
  },
  {
    path: '/partners/wholesale/voice-rates',
    heading: 'Wholesale Voice Termination Rates',
    linkName: 'Wholesale',
    destination: '/partners/wholesale',
    destinationHeading: 'Scale Your Telecoms Empire',
  },
] as const;

let browser: Browser;

before(async () => {
  const response = await fetch(baseUrl).catch((error: unknown) => {
    throw new Error(`Cannot reach ${baseUrl}; start the application before running test:service-pages.`, { cause: error });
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

const openPage = async (
  pathname: string,
  pageErrors: string[] = [],
  javaScriptEnabled = true,
  viewportWidth = 1280,
  viewportHeight = 900,
  mobile = false,
  beforeLoad?: (page: Page) => Promise<void>,
  autoVerifyWhatsApp = true,
) => {
  const page = await browser.newPage({
    viewport: { width: viewportWidth, height: viewportHeight },
    javaScriptEnabled,
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: mobile ? 3 : 1,
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && /hydration|server html|did not match|recoverable/i.test(message.text())) {
      pageErrors.push(message.text());
    }
  });
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === appOrigin || url.protocol === 'data:' || url.protocol === 'blob:') {
      await route.continue();
    } else {
      // External requests are unnecessary for this smoke test and stay blocked.
      await route.abort();
    }
  });
  if (autoVerifyWhatsApp) {
    await page.addInitScript(`
      window.addEventListener('iptone:order-whatsapp-verification', (event) => {
        const detail = event.detail;
        if (!detail) return;
        detail.accepted = true;
        detail.resolve({ whatsappNumber: '0105550100', verificationToken: 'test-whatsapp-verification-token-000000000000' });
        event.stopImmediatePropagation();
      });
    `);
    await page.route('**/api/order-emails/submit', async (route) => {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'smtp_not_configured',
          error: 'Order email delivery is not configured.',
          captureToken: 'test-capture-token',
        }),
      });
    });
  }
  await beforeLoad?.(page);
  await page.goto(`${baseUrl}${pathname}`, { waitUntil: 'load', timeout: 30_000 });
  return page;
};

const captureUmamiEvents = async (page: Page) => {
  await page.addInitScript({
    content: `
      window.__umamiEvents = [];
      window.umami = {
        track(name, data) {
          window.__umamiEvents.push({ name, data: data ?? null });
        },
      };
    `,
  });
};

const chooseNativeOptionByLabel = async (select: import('playwright-core').Locator, label: string) => {
  const index = await select.locator('option').evaluateAll((options, target) => (
    options.findIndex((option) => option.textContent?.trim() === target)
  ), label);
  assert.ok(index > 0, `the native select should contain "${label}" after its placeholder`);
  const value = await select.locator('option').nth(index).getAttribute('value');
  await select.click();
  const listbox = select.page().getByRole('listbox').last();
  let portalOpened = false;
  try {
    await listbox.waitFor({ state: 'visible', timeout: 1500 });
    portalOpened = true;
  } catch {
    // Server-rendered no-JavaScript forms retain the browser's native select.
  }
  if (portalOpened) {
    await listbox.getByRole('option', { name: label, exact: true }).click();
    await listbox.waitFor({ state: 'hidden' });
  } else {
    for (let step = 0; step < index; step += 1) await select.press('ArrowDown');
    await select.press('Enter');
  }
  assert.equal(await select.inputValue(), value);
  return value ?? '';
};

const chooseFirstNativeOption = async (select: import('playwright-core').Locator) => {
  const label = (await select.locator('option').nth(1).innerText()).trim();
  return chooseNativeOptionByLabel(select, label);
};

const chooseCustomOption = async (page: Page, control: import('playwright-core').Locator, label: string) => {
  await control.click();
  assert.equal(await control.getAttribute('aria-expanded'), 'true', 'clicking the dropdown should open its menu');
  await page.getByRole('option', { name: label, exact: true }).click();
  assert.equal(await control.getAttribute('aria-expanded'), 'false', 'choosing an option should close its menu');
  return label;
};

const mockSuccessfulFormspree = async (page: Page) => {
  const submissions: Record<string, unknown>[] = [];
  await page.route('**/api/order-emails/submit', async (route) => {
    const body = route.request().postData();
    const payload = body ? JSON.parse(body) as { fields?: Record<string, unknown> } : {};
    submissions.push(payload.fields || payload as Record<string, unknown>);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ sent: true, salesSent: true, customerSent: true }),
    });
  });
  await page.route(formSubmissionRoute, async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'POST, OPTIONS',
          'access-control-allow-headers': 'Accept, Content-Type',
        },
      });
      return;
    }
    const body = route.request().postData();
    submissions.push(body ? JSON.parse(body) as Record<string, unknown> : {});
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ ok: true }),
    });
  });
  return submissions;
};

const mockDelayedFormspree = async (page: Page) => {
  const submissions: Record<string, unknown>[] = [];
  let releaseResponse!: () => void;
  const responseGate = new Promise<void>((resolve) => {
    releaseResponse = resolve;
  });

  await page.route('**/api/order-emails/submit', async (route) => {
    const body = route.request().postData();
    const payload = body ? JSON.parse(body) as { fields?: Record<string, unknown> } : {};
    submissions.push(payload.fields || payload as Record<string, unknown>);
    await responseGate;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ sent: true, salesSent: true, customerSent: true }),
    });
  });
  await page.route(formSubmissionRoute, async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'POST, OPTIONS',
          'access-control-allow-headers': 'Accept, Content-Type',
        },
      });
      return;
    }

    const body = route.request().postData();
    submissions.push(body ? JSON.parse(body) as Record<string, unknown> : {});
    await responseGate;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ ok: true }),
    });
  });

  return { submissions, releaseResponse };
};

const fillRequiredHostedPbxForm = async (
  form: import('playwright-core').Locator,
  useNativeSelects = false,
) => {
  for (const select of await form.locator('select:visible').all()) {
    if (useNativeSelects) {
      const optionCount = await select.locator('option').count();
      assert.ok(optionCount > 0, 'required selects should include an option');
      await select.selectOption({ index: Math.min(1, optionCount - 1) });
      continue;
    }
    await select.click();
    const listbox = form.page().getByRole('listbox').last();
    await listbox.waitFor({ state: 'visible' });
    await select.press('ArrowDown');
    await select.press('Enter');
    await listbox.waitFor({ state: 'hidden' });
  }

  for (const dropdown of await form.locator('button[role="combobox"]:visible').all()) {
    await dropdown.click();
    const option = form.page().getByRole('listbox').last().getByRole('option').first();
    await option.waitFor({ state: 'visible' });
    await option.click();
  }

  for (const input of await form.locator('input[required]').all()) {
    const type = await input.getAttribute('type');
    if (type === 'radio') {
      continue;
    } else if (type === 'checkbox') {
      await input.check();
    } else if (type === 'number') {
      await input.fill((await input.getAttribute('min')) || '1');
    } else if (type === 'tel') {
      await input.fill('0105550100');
    } else if (type === 'email') {
      await input.fill('pbx-browser@example.test');
    } else {
      await input.fill('PBX Browser Test');
    }
  }
  for (const textarea of await form.locator('textarea[required]').all()) {
    await textarea.fill('Automated order form test');
  }
};

const mockFailedFormspree = async (page: Page) => {
  const submissions: Record<string, unknown>[] = [];
  await page.route('**/api/order-emails/submit', async (route) => {
    const body = route.request().postData();
    const payload = body ? JSON.parse(body) as { fields?: Record<string, unknown> } : {};
    submissions.push(payload.fields || payload as Record<string, unknown>);
    await route.fulfill({
      status: 502,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Test-only email delivery failure' }),
    });
  });
  await page.route(formSubmissionRoute, async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'POST, OPTIONS',
          'access-control-allow-headers': 'Accept, Content-Type',
        },
      });
      return;
    }
    const body = route.request().postData();
    submissions.push(body ? JSON.parse(body) as Record<string, unknown> : {});
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ ok: false }),
    });
  });
  return submissions;
};

for (const service of servicePages) {
  test(`${service.path} hydrates with its page content and controls`, { timeout: 45_000 }, async () => {
    const page = await openPage(service.path);
    try {
      await page.getByRole('heading', { level: 1, name: service.heading, exact: true })
        .waitFor({ state: 'visible' });
      await page.getByRole('banner').waitFor({ state: 'visible' });

      if (service.hasForm) {
        if (service.path === '/services/number-porting') {
          await page.getByRole('button', { name: 'Build Your Port Order', exact: true }).click();
          await page.getByRole('dialog', { name: 'Number Setup Order' }).waitFor({ state: 'visible' });
        }
        const name = page.locator('form').first().locator('#name');
        await name.fill('SSR Browser Check');
        assert.equal(await name.inputValue(), 'SSR Browser Check');
      }
    } finally {
      await page.close();
    }
  });
}

for (const service of lteAndDataSimPages) {
  test(`${service.path} hydrates with its page content`, { timeout: 45_000 }, async () => {
    const page = await openPage(service.path);
    try {
      await page.getByRole('heading', { level: 1, name: service.heading, exact: true })
        .waitFor({ state: 'visible' });
      await page.getByRole('banner').waitFor({ state: 'visible' });
    } finally {
      await page.close();
    }
  });
}

for (const request of noJavaScriptPackageRequests) {
  test(`${request.path} accepts a package request without JavaScript`, { timeout: 45_000 }, async () => {
    const page = await openPage(request.path, [], false);
    const submissions: { method: string; body: string }[] = [];

    try {
      const form = page.locator('[data-package-request]');
      await form.waitFor({ state: 'visible' });
      assert.equal(await form.getAttribute('method'), 'POST');
      assert.equal(await new URL(await form.getAttribute('action') || '', baseUrl).href, formSubmissionUrl);

      await page.route(formSubmissionRoute, async (route) => {
        const request = route.request();
        submissions.push({
          method: request.method(),
          body: request.postData() || '',
        });
        await route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: '<p>Request received</p>',
        });
      });

      await form.locator('[name="name"]').fill('No JavaScript Browser Check');
      await form.locator('[name="_replyto"]').fill('no-js@example.invalid');
      await form.locator('[name="phone"]').fill('0105550100');
      const packageField = form.locator('[name="package"]');
      if (await packageField.evaluate((element) => element.tagName === 'SELECT')) {
        await chooseNativeOptionByLabel(packageField, request.package);
      } else {
        await packageField.fill(request.package);
      }

      await Promise.all([
        page.waitForRequest((sentRequest) => (
          sentRequest.url() === formSubmissionUrl && sentRequest.method() === 'POST'
        )),
        form.getByRole('button', { name: 'Send package request', exact: true }).click(),
      ]);

      assert.equal(submissions.length, 1);
      assert.equal(submissions[0].method, 'POST');
      const body = new URLSearchParams(submissions[0].body);
      assert.equal(body.get('service'), request.service);
      assert.equal(body.get('name'), 'No JavaScript Browser Check');
      assert.equal(body.get('_replyto'), 'no-js@example.invalid');
      assert.equal(body.get('phone'), '0105550100');
      assert.equal(body.get('package'), request.package);
    } finally {
      await page.close();
    }
  });
}

test('MobiContact order captures seats, porting, rental, and the selected minute bundle', { timeout: 60_000 }, async () => {
  const page = await openPage('/services/call-center-solutions');
  let submitted: Record<string, unknown> | null = null;
  await page.route('**/api/order-emails/submit', async (route) => {
    submitted = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });

  try {
    await page.getByText('Every channel, one agent workspace.', { exact: true }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Build your MobiContact order' }).click();
    const modal = page.getByRole('dialog', { name: 'Build your MobiContact order' });
    await modal.waitFor({ state: 'visible' });

    await modal.getByLabel('Contact name').fill('Test Contact');
    await modal.getByLabel('Company').fill('Example Business');
    await modal.getByLabel('Email address').fill('contact@example.test');
    await modal.getByLabel('MobiContact seats / users').fill('3');
    await modal.locator('input[name="phone-choice"][value="port"]').check();
    await modal.getByLabel('Number to port 1').fill('0105550123');
    await modal.getByRole('button', { name: 'Add a number' }).click();
    await modal.getByLabel('Number to port 2').fill('0115550124');
    await modal.getByRole('button', { name: 'Add a number' }).click();
    await modal.getByLabel('Number to port 3').fill('0135550125');
    await modal.getByRole('radio', { name: /Yearly rental/ }).check();
    await modal.locator('#mobi-bundle').selectOption('500');

    assert.match(await modal.getByText('Yearly line rental (3 numbers)').locator('..').innerText(), /R597/);
    assert.match(await modal.getByText('Porting (3 × R150)').locator('..').innerText(), /R450/);
    await modal.getByRole('button', { name: 'Remove number 2' }).click();

    assert.equal(await modal.getByLabel('Number to port 1').inputValue(), '0105550123');
    assert.equal(await modal.getByLabel('Number to port 2').inputValue(), '0135550125');
    assert.match(await modal.getByText('Yearly line rental (2 numbers)').locator('..').innerText(), /R398/);
    assert.match(await modal.getByText('Porting (2 × R200)').locator('..').innerText(), /R400/);
    assert.match(await modal.getByText('Upfront rental and porting').locator('..').innerText(), /R798/);
    assert.match(await modal.getByText('Due now estimate').locator('..').innerText(), /R1[\s,]822/);
    assert.match(await modal.getByText('Monthly recurring after upfront charges').locator('..').innerText(), /R1[\s,]024/);

    await modal.locator('form').evaluate((form) => (form as HTMLFormElement).requestSubmit());
    await modal.getByText('Telephone is required.', { exact: false }).waitFor({ state: 'visible' });
    assert.equal(submitted, null, 'invalid contact telephone must not submit');

    await modal.getByLabel('Telephone').fill('0125550100');
    await modal.getByRole('button', { name: 'Request MobiContact' }).click();
    await modal.getByRole('status').waitFor({ state: 'visible' });

    const payload = submitted as { formKey?: string; fields?: Record<string, string> } | null;
    assert.equal(payload?.formKey, 'mobicontact');
    assert.equal(payload?.fields?.telephone, '0125550100');
    assert.equal(payload?.fields?.seats, '3');
    assert.equal(payload?.fields?.number_setup_type, 'port');
    assert.equal(payload?.fields?.ported_numbers, '0105550123\n0135550125');
    assert.equal(payload?.fields?.number_count, '2');
    assert.equal(payload?.fields?.porting_fee, 'R400');
    assert.equal(payload?.fields?.number_rental, 'Yearly rental: R199 x 2 numbers = R398 per year');
    assert.equal(payload?.fields?.minute_bundle, '500 minutes — R199 per month');
    assert.equal(payload?.fields?.total_due_now?.replace(/\u00a0/g, ','), 'R1,822');
    assert.equal(payload?.fields?.monthly_recurring?.replace(/\u00a0/g, ','), 'R1,024');
  } finally {
    await page.close();
  }
});

test('MobiContact order prices the 100-minute monthly bundle at R49', { timeout: 60_000 }, async () => {
  const page = await openPage('/services/call-center-solutions');
  try {
    await page.getByRole('button', { name: 'Build your MobiContact order' }).click();
    const modal = page.getByRole('dialog', { name: 'Build your MobiContact order' });
    await modal.waitFor({ state: 'visible' });
    await modal.locator('#mobi-bundle').selectOption('100');

    const estimate = modal.locator('section[aria-labelledby="mobi-estimate"]');
    const estimateText = await estimate.innerText();
    assert.match(estimateText, /Minute bundle\s+R49 \/ month/);
    assert.match(estimateText, /Due now estimate\s+R373/);
    assert.match(estimateText, /Monthly recurring after upfront charges\s+R373/);
  } finally {
    await page.close();
  }
});

test('MobiContact keeps number totals and submitted fields in sync when switching setup', { timeout: 60_000 }, async () => {
  const page = await openPage('/services/call-center-solutions');
  let captureSubmitted!: (payload: { formKey?: string; fields?: Record<string, string> }) => void;
  let releaseSubmission!: () => void;
  const submittedRequest = new Promise<{ formKey?: string; fields?: Record<string, string> }>((resolve) => {
    captureSubmitted = resolve;
  });
  const submissionGate = new Promise<void>((resolve) => {
    releaseSubmission = resolve;
  });
  await page.route('**/api/order-emails/submit', async (route) => {
    captureSubmitted(route.request().postDataJSON() as { formKey?: string; fields?: Record<string, string> });
    await submissionGate;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });

  try {
    await page.getByText('Every channel, one agent workspace.', { exact: true }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Build your MobiContact order' }).click();
    const modal = page.getByRole('dialog', { name: 'Build your MobiContact order' });
    await modal.waitFor({ state: 'visible' });

    await modal.getByLabel('Contact name').fill('Setup Switch Contact');
    await modal.getByLabel('Company').fill('Example Business');
    await modal.getByLabel('Email address').fill('contact@example.test');
    await modal.getByLabel('Telephone').fill('0125550100');
    await modal.getByRole('radio', { name: 'Yearly rental' }).check();
    await modal.locator('#mobi-bundle').selectOption('250');
    await modal.locator('input[name="phone-choice"][value="port"]').check();
    await modal.getByLabel('Number to port 1').fill('0105550123');
    await modal.getByRole('button', { name: 'Add a number' }).click();
    await modal.getByLabel('Number to port 2').fill('0115550124');

    assert.match(await modal.getByText('Yearly line rental (2 numbers)').locator('..').innerText(), /R398/);
    assert.match(await modal.getByText('Porting (2 × R200)').locator('..').innerText(), /R400/);
    assert.match(await modal.getByText('Upfront rental and porting').locator('..').innerText(), /R798/);
    assert.match(await modal.getByText('Due now estimate').locator('..').innerText(), /R1[\s,]172/);

    await modal.getByRole('radio', { name: 'Monthly rental' }).check();
    assert.match(await modal.getByText('Monthly line rental (2 numbers)').locator('..').innerText(), /R98/);
    assert.match(await modal.getByText('Upfront rental and porting').locator('..').innerText(), /R400/);
    assert.match(await modal.getByText('Due now estimate').locator('..').innerText(), /R872/);
    assert.match(await modal.getByText('Monthly recurring after upfront charges').locator('..').innerText(), /R472/);

    await modal.getByRole('radio', { name: 'Yearly rental' }).check();
    assert.match(await modal.getByText('Yearly line rental (2 numbers)').locator('..').innerText(), /R398/);
    assert.match(await modal.getByText('Upfront rental and porting').locator('..').innerText(), /R798/);
    assert.match(await modal.getByText('Due now estimate').locator('..').innerText(), /R1[\s,]172/);
    assert.match(await modal.getByText('Monthly recurring after upfront charges').locator('..').innerText(), /R374/);

    await modal.locator('input[name="phone-choice"][value="new"]').check();
    await modal.locator('#mobi-area').selectOption('021');
    assert.match(await modal.getByText('Yearly line rental (1 number)').locator('..').innerText(), /R199/);
    assert.equal(await modal.getByText('Porting (1 × R200)').count(), 0);
    assert.match(await modal.getByText('Upfront rental and porting').locator('..').innerText(), /R199/);
    assert.match(await modal.getByText('Due now estimate').locator('..').innerText(), /R573/);
    assert.match(await modal.getByText('Monthly recurring after upfront charges').locator('..').innerText(), /R374/);

    await modal.getByRole('radio', { name: 'Monthly rental' }).check();
    assert.match(await modal.getByText('Monthly line rental (1 number)').locator('..').innerText(), /R49/);
    assert.equal(await modal.getByText('Upfront rental and porting').count(), 0);
    assert.match(await modal.getByText('Due now estimate').locator('..').innerText(), /R423/);
    assert.match(await modal.getByText('Monthly recurring after upfront charges').locator('..').innerText(), /R423/);

    await modal.getByRole('button', { name: 'Request MobiContact' }).click();
    const newNumberSubmission = await submittedRequest;
    assert.equal(newNumberSubmission.formKey, 'mobicontact');
    assert.equal(newNumberSubmission.fields?.number_setup_type, 'new');
    assert.equal(newNumberSubmission.fields?.number_setup, 'New number');
    assert.equal(newNumberSubmission.fields?.phone_choice, 'New South African number, area code 021');
    assert.equal(newNumberSubmission.fields?.area_code, '021');
    assert.equal(newNumberSubmission.fields?.ported_numbers, '');
    assert.equal(newNumberSubmission.fields?.number_count, '1');
    assert.equal(newNumberSubmission.fields?.porting_fee, 'R0');
    assert.equal(newNumberSubmission.fields?.line_rental_frequency, 'monthly');
    assert.equal(newNumberSubmission.fields?.number_rental, 'Monthly rental: R49 x 1 number = R49 per month');
    assert.equal(newNumberSubmission.fields?.upfront_estimate, 'R0');
    assert.equal(newNumberSubmission.fields?.total_due_now, 'R423');
    assert.equal(newNumberSubmission.fields?.monthly_recurring, 'R423');
    assert.equal(newNumberSubmission.fields?.monthly_estimate, 'R423');

    await modal.locator('input[name="phone-choice"][value="port"]').check();
    assert.deepEqual(
      await Promise.all([
        modal.getByLabel('Number to port 1').inputValue(),
        modal.getByLabel('Number to port 2').inputValue(),
      ]),
      ['0105550123', '0115550124'],
    );
    assert.match(await modal.getByText('Monthly line rental (2 numbers)').locator('..').innerText(), /R98/);
    assert.match(await modal.getByText('Porting (2 × R200)').locator('..').innerText(), /R400/);
    assert.match(await modal.getByText('Upfront rental and porting').locator('..').innerText(), /R400/);
    assert.match(await modal.getByText('Due now estimate').locator('..').innerText(), /R872/);
    assert.match(await modal.getByText('Monthly recurring after upfront charges').locator('..').innerText(), /R472/);
  } finally {
    releaseSubmission();
    await page.close();
  }
});

test('required-fields guard covers enquiry forms and dynamically opened order modals', { timeout: 60_000 }, async () => {
  const page = await openPage('/services/call-center-solutions');
  try {
    await page.waitForFunction(() => {
      const form = document.querySelector('form[data-require-all-fields]');
      return Boolean(form && [...form.querySelectorAll('input, select, textarea')].some((control) => (control as HTMLElement).getClientRects().length));
    });
    const enquiryMissingRequired = await page.locator('form[data-require-all-fields]').first().evaluate((form) => (
      [...form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea')]
        .filter((control) => control.type !== 'hidden' && control.getClientRects().length > 0 && !control.required)
        .map((control) => control.name || control.id || control.type)
    ));
    assert.deepEqual(enquiryMissingRequired, []);
  } finally {
    await page.close();
  }

  const orderPage = await openPage('/services/hosted-pbx/vodia');
  try {
    await orderPage.getByRole('button', { name: 'Sign Up Now' }).first().click();
    const form = orderPage.locator('#vodia-signup-modal form[action="/api/order-emails/no-script"]');
    await form.waitFor({ state: 'visible' });
    await orderPage.waitForFunction(() => {
      const form = document.querySelector('#vodia-signup-modal form[action="/api/order-emails/no-script"]');
      return Boolean(form && [...form.querySelectorAll('input, select, textarea')].some((control) => (control as HTMLElement).getClientRects().length));
    });
    const orderMissingRequired = await form.evaluate((element) => (
      [...element.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea')]
        .filter((control) => control.type !== 'hidden' && control.getClientRects().length > 0 && !control.required)
        .map((control) => control.name || control.id || control.type)
    ));
    assert.deepEqual(orderMissingRequired, []);
  } finally {
    await orderPage.close();
  }
});

test('MobiContact clears an invalid number error after removing that row', { timeout: 60_000 }, async () => {
  const page = await openPage('/services/call-center-solutions');
  let submitted: Record<string, unknown> | null = null;
  await page.route('**/api/order-emails/submit', async (route) => {
    submitted = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });

  try {
    await page.getByText('Every channel, one agent workspace.', { exact: true }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Build your MobiContact order' }).click();
    const modal = page.getByRole('dialog', { name: 'Build your MobiContact order' });
    await modal.waitFor({ state: 'visible' });

    await modal.getByLabel('Contact name').fill('Test Contact');
    await modal.getByLabel('Company').fill('Example Business');
    await modal.getByLabel('Email address').fill('contact@example.test');
    await modal.getByLabel('Telephone').fill('0125550100');
    await modal.locator('input[name="phone-choice"][value="port"]').check();
    await modal.getByLabel('Number to port 1').fill('123');
    await modal.getByRole('button', { name: 'Add a number' }).click();
    await modal.getByLabel('Number to port 2').fill('0105550123');
    await modal.locator('#mobi-bundle').selectOption('500');

    await modal.getByRole('button', { name: 'Request MobiContact' }).click();
    const numberError = modal.getByRole('alert').filter({ hasText: 'Each number must contain exactly 10 digits.' });
    await numberError.waitFor({ state: 'visible' });
    assert.equal(submitted, null, 'invalid ported number must not submit');

    await modal.getByRole('button', { name: 'Remove number 1' }).click();
    await numberError.waitFor({ state: 'hidden' });
    assert.equal(await modal.getByLabel('Number to port 1').inputValue(), '0105550123');

    await modal.getByRole('button', { name: 'Request MobiContact' }).click();
    await modal.getByRole('status').waitFor({ state: 'visible' });

    const payload = submitted as { fields?: Record<string, string> } | null;
    assert.equal(payload?.fields?.ported_numbers, '0105550123');
    assert.equal(payload?.fields?.number_count, '1');
  } finally {
    await page.close();
  }
});

test('MobiContact keeps its only ported number and matching estimate', { timeout: 60_000 }, async () => {
  const page = await openPage('/services/call-center-solutions');

  try {
    await page.getByText('Every channel, one agent workspace.', { exact: true }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Build your MobiContact order' }).click();
    const modal = page.getByRole('dialog', { name: 'Build your MobiContact order' });
    await modal.waitFor({ state: 'visible' });

    await modal.locator('input[name="phone-choice"][value="port"]').check();
    await modal.getByLabel('Number to port 1').fill('0105550123');
    await modal.locator('#mobi-bundle').selectOption('250');

    assert.equal(await modal.getByLabel('Number to port 1').count(), 1);
    assert.equal(await modal.getByRole('button', { name: /Remove number/ }).count(), 0);
    const estimate = modal.locator('section[aria-labelledby="mobi-estimate"]');
    const estimateText = await estimate.innerText();
    assert.match(estimateText, /MobiContact \(1 × R275\)\s+R275 \/ month/);
    assert.match(estimateText, /Monthly line rental \(1 number\)\s+R49 \/ month/);
    assert.match(estimateText, /Porting \(1 × R200\)\s+R200 once-off/);
    assert.match(estimateText, /Minute bundle\s+R99 \/ month/);
    assert.match(estimateText, /Due now estimate\s+R623/);
    assert.match(estimateText, /Monthly recurring after upfront charges\s+R423/);
  } finally {
    await page.close();
  }
});

test('MobiContact caps porting orders at 25 numbers', { timeout: 90_000 }, async () => {
  const page = await openPage('/services/call-center-solutions');
  let submitted: Record<string, unknown> | null = null;
  await page.route('**/api/order-emails/submit', async (route) => {
    submitted = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });

  try {
    await page.getByRole('button', { name: 'Build your MobiContact order' }).click();
    const modal = page.getByRole('dialog', { name: 'Build your MobiContact order' });
    await modal.waitFor({ state: 'visible' });
    await modal.getByLabel('Contact name').fill('Maximum Porting Order');
    await modal.getByLabel('Company').fill('Example Business');
    await modal.getByLabel('Email address').fill('max-porting@example.test');
    await modal.getByLabel('Telephone').fill('0125550100');
    await modal.locator('input[name="phone-choice"][value="port"]').check();
    await modal.locator('#mobi-bundle').selectOption('250');

    const addButton = modal.getByRole('button', { name: 'Add a number', exact: true });
    for (let count = 1; count < 25; count += 1) {
      await addButton.click();
    }
    assert.equal(await modal.locator('input[id^="mobi-port-"]').count(), 25);
    assert.equal(await addButton.isDisabled(), true, 'the add control must stop at 25 ported numbers');
    await addButton.evaluate((button) => (button as HTMLButtonElement).click());
    assert.equal(await modal.locator('input[id^="mobi-port-"]').count(), 25, 'a disabled click must not add a 26th row');

    const portedNumbers: string[] = [];
    for (let index = 1; index <= 25; index += 1) {
      const number = `010555${String(index).padStart(4, '0')}`;
      portedNumbers.push(number);
      await modal.getByLabel(`Number to port ${index}`, { exact: true }).fill(number);
    }

    const portingSummary = await modal.getByText('Porting (25 × R150)').locator('..').innerText();
    assert.ok(portingSummary.replace(/\D/g, '').endsWith('3750'), '25 numbers should remain selected and total R3,750 in porting fees');
    assert.match(
      await modal.getByText('Monthly line rental (25 numbers)').locator('..').innerText(),
      /25 numbers/,
    );

    await modal.getByRole('button', { name: 'Request MobiContact' }).click();
    await modal.getByRole('status').waitFor({ state: 'visible' });
    const payload = submitted as { formKey?: string; fields?: Record<string, string> } | null;
    assert.equal(payload?.formKey, 'mobicontact');
    assert.equal(payload?.fields?.number_count, '25');
    assert.deepEqual(payload?.fields?.ported_numbers?.split('\n'), portedNumbers);
    assert.equal(new Set(payload?.fields?.ported_numbers?.split('\n')).size, 25);
    assert.ok((payload?.fields?.ported_numbers?.split('\n') || []).every((number) => /^\d{10}$/.test(number)));
    assert.equal(payload?.fields?.porting_fee?.replace(/\D/g, ''), '3750');
  } finally {
    await page.close();
  }
});

test('LTE navigation reaches the MTN data SIM order form after hydration', { timeout: 45_000 }, async () => {
  const page = await openPage('/connectivity/lte-5g');
  try {
    await page.getByRole('heading', { level: 1, name: 'Wireless Speed, Unleashed.', exact: true })
      .waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Data Sim', exact: true }).click();
    await page.waitForURL(`${baseUrl}/connectivity/data-sim/mtn`);
    await page.getByRole('heading', { level: 1, name: 'Data That Moves With You.', exact: true })
      .waitFor({ state: 'visible' });

    await page.getByRole('button', { name: 'Order Now' }).first().click();
    const name = page.locator('form').last().locator('#name');
    await name.waitFor({ state: 'visible' });
    await name.fill('LTE Browser Check');
    assert.equal(await name.inputValue(), 'LTE Browser Check');
  } finally {
    await page.close();
  }
});

test('data SIM enquiry form works after hydration', { timeout: 45_000 }, async () => {
  const page = await openPage('/connectivity/data-sim');
  try {
    await page.getByRole('heading', { level: 1, name: 'Pure Data, Pure Speed.', exact: true })
      .waitFor({ state: 'visible' });
    const name = page.locator('[data-package-request]').locator('[name="name"]');
    await name.fill('Data SIM Browser Check');
    assert.equal(await name.inputValue(), 'Data SIM Browser Check');
  } finally {
    await page.close();
  }
});

test('MTN data SIM order form works after hydration', { timeout: 45_000 }, async () => {
  const page = await openPage('/connectivity/data-sim/mtn');
  try {
    await page.getByRole('heading', { level: 1, name: 'Data That Moves With You.', exact: true })
      .waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Order Now' }).first().click();

    const name = page.locator('form').last().locator('#name');
    await name.waitFor({ state: 'visible' });
    await name.fill('MTN Data SIM Browser Check');
    assert.equal(await name.inputValue(), 'MTN Data SIM Browser Check');
  } finally {
    await page.close();
  }
});

const packageRequestPages = [
  {
    path: '/connectivity/lte-5g/fixed',
    package: 'Fixed LTE router package',
  },
  {
    path: '/connectivity/lte-5g/mobile',
    package: 'Mobile LTE 20GB package',
  },
  {
    path: '/connectivity/lte-5g/telkom-data-sim',
    package: 'Telkom Data SIM 20GB',
  },
  {
    path: '/connectivity/lte-5g/telkom-one',
    package: 'Telkom One Pro (R459.00/month)',
  },
] as const;

for (const product of packageRequestPages) {
  test(`${product.path} package request validates and accepts customer details`, { timeout: 45_000 }, async () => {
    const page = await openPage(product.path);
    try {
      const form = page.locator('[data-package-request]');
      await form.waitFor({ state: 'visible' });
      assert.equal(
        await form.evaluate((element) => (element as HTMLFormElement).checkValidity()),
        false,
        'required package-request fields should prevent an incomplete request',
      );

      await form.locator('[name="name"]').fill('LTE Product Browser Check');
      await form.locator('[name="_replyto"]').fill('lte-product@example.invalid');
      await form.locator('[name="phone"]').fill('0105550100');
      await form.locator('[name="whatsapp_number"]').fill('0836000152');
      const packageField = form.locator('[name="package"]');
      if (await packageField.evaluate((element) => element.tagName === 'SELECT')) {
        await chooseNativeOptionByLabel(packageField, product.package);
      } else {
        await packageField.fill(product.package);
      }
      await form.locator('[name="location"]').fill('Johannesburg');
      await form.locator('[name="message"]').fill('Please confirm coverage and availability.');

      assert.equal(await packageField.inputValue(), product.package);
      assert.equal(
        await form.evaluate((element) => (element as HTMLFormElement).checkValidity()),
        true,
        'the completed package request should pass browser validation',
      );
      assert.equal(await form.locator('[name="name"]').inputValue(), 'LTE Product Browser Check');
      assert.equal(await form.locator('[name="_replyto"]').inputValue(), 'lte-product@example.invalid');
      assert.equal(await form.locator('[name="phone"]').inputValue(), '0105550100');
      assert.equal(await form.locator('[name="location"]').inputValue(), 'Johannesburg');
      assert.equal(
        await form.locator('[name="message"]').inputValue(),
        'Please confirm coverage and availability.',
      );
    } finally {
      await page.close();
    }
  });
}

test('Telkom One order shows a failure and succeeds when the customer retries', { timeout: 45_000 }, async () => {
  const page = await openPage('/connectivity/lte-5g/telkom-one');
  const submissions: { method: string; body: string }[] = [];

  try {
    await page.locator('#pricing').getByRole('button', { name: 'Order Now', exact: true }).nth(1).click();
    const dialog = page.getByRole('dialog', { name: 'Order Telkom One: Telkom One Pro' });
    await dialog.waitFor({ state: 'visible' });

    const form = dialog.locator('form');
    await form.getByRole('button', { name: 'Submit Order', exact: true }).click();
    await dialog.getByText('Name is required.', { exact: true }).waitFor({ state: 'visible' });
    await dialog.getByText('Email is required.', { exact: true }).waitFor({ state: 'visible' });
    await dialog.getByText('You must accept the terms and conditions.', { exact: true }).waitFor({ state: 'visible' });
    assert.equal(await dialog.locator('#name').getAttribute('aria-invalid'), 'true');
    assert.equal(await dialog.locator('#province').getAttribute('aria-invalid'), 'true');

    await dialog.locator('#name').fill('Telkom One Browser Check');
    await dialog.locator('#phone').fill('0105550100');
    await dialog.locator('#email').fill('not-an-email');
    await dialog.locator('#streetAddress').fill('123 Browser Test Road');
    await dialog.locator('#suburb').fill('Test Suburb');
    await dialog.locator('#city').fill('Johannesburg');
    await dialog.locator('#postalCode').fill('2196');
    await chooseNativeOptionByLabel(dialog.locator('#province'), 'Gauteng');
    await form.getByRole('button', { name: 'Submit Order', exact: true }).click();
    await dialog.getByText('Email address is invalid.', { exact: true }).waitFor({ state: 'visible' });

    await dialog.locator('#email').fill('telkom-one@example.invalid');
    await dialog.locator('#terms').check();

    let attempts = 0;
    await page.route('**/api/order-emails/submit', async (route) => {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'smtp_not_configured' }),
      });
    });
    await page.route(formSubmissionRoute, async (route) => {
      const request = route.request();
      submissions.push({
        method: request.method(),
        body: request.postData() || '',
      });
      attempts += 1;
      await route.fulfill({
        status: attempts === 1 ? 503 : 200,
        contentType: 'application/json',
        body: attempts === 1 ? '{"ok":false}' : '{"ok":true}',
      });
    });

    await Promise.all([
      page.waitForRequest((request) => (
        request.url() === formSubmissionUrl && request.method() === 'POST'
      )),
      form.getByRole('button', { name: 'Submit Order', exact: true }).click(),
    ]);

    const submitButton = form.getByRole('button', { name: 'Submit Order', exact: true });
    const errorMessage = "We couldn't submit your order. Your details are still here; please try again.";
    await dialog.getByRole('alert').getByText(errorMessage, { exact: true }).waitFor({ state: 'visible' });
    assert.equal(await submitButton.isEnabled(), true, 'the customer should be able to retry');
    assert.equal(await dialog.locator('#name').inputValue(), 'Telkom One Browser Check');
    assert.equal(await dialog.locator('#email').inputValue(), 'telkom-one@example.invalid');
    assert.equal(submissions.length, 1);

    await Promise.all([
      page.waitForResponse((response) => (
        response.url() === formSubmissionUrl && response.request().method() === 'POST'
      )),
      submitButton.click(),
    ]);

    assert.equal(submissions.length, 2);
    assert.equal(submissions[0].method, 'POST');
    assert.equal(submissions[1].method, 'POST');
    const body = JSON.parse(submissions[1].body) as Record<string, string>;
    assert.equal(body.name, 'Telkom One Browser Check');
    assert.equal(body.email, 'telkom-one@example.invalid');
    assert.equal(body.phone, '0105550100');
    assert.equal(body.streetAddress, '123 Browser Test Road');
    assert.equal(body.suburb, 'Test Suburb');
    assert.equal(body.city, 'Johannesburg');
    assert.equal(body.postalCode, '2196');
    assert.equal(body.province, 'Gauteng');
    assert.equal(body.plan_selection, 'Telkom One Pro (R459.00/month)');
    await dialog.getByRole('heading', { name: 'Thank You!', exact: true }).waitFor({ state: 'visible' });
  } finally {
    await page.close();
  }
});

test('landline number order supports shared number setup and submits the selected plan', { timeout: 60_000 }, async () => {
  const whatsappRequests: Array<{ path: string; body: Record<string, unknown> }> = [];
  const page = await openPage(
    '/services/landline-numbers',
    [],
    true,
    1280,
    900,
    false,
    async (currentPage) => {
      await currentPage.route('**/api/whatsapp-otp/status', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ otpRequired: true }),
        });
      });
      await currentPage.route('**/api/whatsapp-otp/send', async (route) => {
        whatsappRequests.push({ path: 'send', body: JSON.parse(route.request().postData() || '{}') });
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ challengeId: 'aa33bb44-cc55-4dd6-8ee7-ff0011223344', expiresInSeconds: 300 }),
        });
      });
      await currentPage.route('**/api/whatsapp-otp/verify', async (route) => {
        whatsappRequests.push({ path: 'verify', body: JSON.parse(route.request().postData() || '{}') });
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            verified: true,
            phoneNumber: '0836000152',
            verificationToken: 'test-whatsapp-verification-token-000000000000',
          }),
        });
      });
    },
    false,
  );
  const submissions = await mockSuccessfulFormspree(page);
  const orderRequests: Record<string, unknown>[] = [];
  await page.route('**/api/order-emails/submit', async (route) => {
    orderRequests.push(JSON.parse(route.request().postData() || '{}') as Record<string, unknown>);
    await route.fallback();
  });
  try {
    const form = page.locator('#order-section form');
    await form.waitFor({ state: 'visible' });
    await form.locator('#landline-numbers-area-code').selectOption('010');
    const areaCode = await form.locator('#landline-numbers-area-code').inputValue();
    await chooseCustomOption(page, form.locator('#numberRental'), 'Yearly Rental (R199/yr)');
    assert.ok((await page.locator('#order-section').innerText()).includes('R199'));
    const rental = await chooseCustomOption(page, form.locator('#numberRental'), 'Monthly Rental (R49/pm)');
    const bundle = await chooseCustomOption(page, form.locator('#minuteBundle'), '250 minutes - R99 pm');
    await form.locator('#name').fill('Landline Browser Check');
    await form.locator('#company').fill('Automated Test Company');
    await form.locator('#email').fill('landline@example.test');
    await form.locator('#contactNumber').fill('0105550100');
    await form.locator('#terms').check();

    assert.equal(areaCode, '010');
    assert.equal(rental, 'Monthly Rental (R49/pm)');
    assert.equal(bundle, '250 minutes - R99 pm');
    assert.ok((await page.locator('#order-section').innerText()).includes('R148'));

    await form.getByRole('button', { name: 'Complete Sign Up', exact: true }).click();
    const verificationDialog = page.getByRole('dialog', { name: 'Verify your WhatsApp number' });
    await verificationDialog.waitFor({ state: 'visible' });
    assert.equal(await verificationDialog.locator('#order-whatsapp-number').inputValue(), '0105550100');
    await verificationDialog.getByRole('button', { name: 'Send WhatsApp code' }).click();
    await verificationDialog.locator('#order-whatsapp-code').fill('123456');
    await verificationDialog.getByRole('button', { name: 'Verify and submit order' }).click();
    await page.getByRole('heading', { name: 'Application Received!', exact: true }).waitFor({ state: 'visible' });
    assert.deepEqual(whatsappRequests.map(({ path }) => path), ['send', 'verify']);
    assert.equal(whatsappRequests[0].body.phoneNumber, '0105550100');
    assert.equal(whatsappRequests[1].body.code, '123456');
    assert.equal(orderRequests[0].whatsappVerificationToken, 'test-whatsapp-verification-token-000000000000');
    assert.equal(submissions.length, 1);
    assert.equal(submissions[0].whatsapp_number, '0836000152');
    assert.equal(submissions[0].area_code, areaCode);
    assert.equal(submissions[0].number_setup_type, 'new');
    assert.equal(submissions[0].numberRental, 'Monthly Rental - R49 pm');
    assert.equal(submissions[0].minuteBundle, '250 minutes');
    assert.equal(submissions[0].total_due_now, 'R148.00');
  } finally {
    await page.close();
  }
});

test('landline number order collects WhatsApp number without OTP before Admin setup', { timeout: 60_000 }, async () => {
  const whatsappRequests: string[] = [];
  const page = await openPage(
    '/services/landline-numbers',
    [],
    true,
    1280,
    900,
    false,
    async (currentPage) => {
      await currentPage.route('**/api/whatsapp-otp/status', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ otpRequired: false }),
        });
      });
      for (const path of ['send', 'verify']) {
        await currentPage.route(`**/api/whatsapp-otp/${path}`, async (route) => {
          whatsappRequests.push(path);
          await route.fulfill({ status: 500, body: 'OTP should not be requested' });
        });
      }
    },
    false,
  );
  const submissions = await mockSuccessfulFormspree(page);
  const orderRequests: Record<string, unknown>[] = [];
  await page.route('**/api/order-emails/submit', async (route) => {
    orderRequests.push(JSON.parse(route.request().postData() || '{}') as Record<string, unknown>);
    await route.fallback();
  });
  try {
    const form = page.locator('#order-section form');
    await form.waitFor({ state: 'visible' });
    await form.locator('#landline-numbers-area-code').selectOption('010');
    await chooseCustomOption(page, form.locator('#numberRental'), 'Monthly Rental (R49/pm)');
    await chooseCustomOption(page, form.locator('#minuteBundle'), '250 minutes - R99 pm');
    await form.locator('#name').fill('Landline Without OTP Browser Check');
    await form.locator('#company').fill('Automated Test Company');
    await form.locator('#email').fill('landline-no-otp@example.test');
    await form.locator('#contactNumber').fill('0105550100');
    await form.locator('#terms').check();
    await form.getByRole('button', { name: 'Complete Sign Up', exact: true }).click();

    const numberDialog = page.getByRole('dialog', { name: 'Enter your WhatsApp number' });
    await numberDialog.waitFor({ state: 'visible' });
    const whatsappInput = numberDialog.locator('#order-whatsapp-number');
    assert.equal(await whatsappInput.getAttribute('required'), '');
    await whatsappInput.fill('0836000152');
    await numberDialog.getByRole('button', { name: 'Continue with WhatsApp number' }).click();

    await page.getByRole('heading', { name: 'Application Received!', exact: true }).waitFor({ state: 'visible' });
    assert.deepEqual(whatsappRequests, []);
    assert.equal(submissions.length, 1);
    assert.equal(submissions[0].whatsapp_number, '0836000152');
    assert.equal('whatsappVerificationToken' in orderRequests[0], false);
  } finally {
    await page.close();
  }
});

test('landline sign-up explains submission failures and keeps the entered details', { timeout: 60_000 }, async () => {
  const page = await openPage('/services/landline-numbers');
  await page.route('**/api/order-emails/submit', async (route) => {
    await route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Check the order form details and email address before submitting.' }),
    });
  });

  try {
    const form = page.locator('#order-section form');
    await form.locator('#landline-numbers-area-code').selectOption('010');
    await chooseCustomOption(page, form.locator('#numberRental'), 'Monthly Rental (R49/pm)');
    await chooseCustomOption(page, form.locator('#minuteBundle'), '250 minutes - R99 pm');
    await form.locator('#name').fill('Landline Error Check');
    await form.locator('#company').fill('Automated Test Company');
    await form.locator('#email').fill('landline-error@example.test');
    await form.locator('#contactNumber').fill('0105550100');
    await form.locator('#terms').check();
    await form.getByRole('button', { name: 'Complete Sign Up', exact: true }).click();

    const alert = page.getByRole('alert');
    await alert.waitFor({ state: 'visible' });
    assert.match(await alert.innerText(), /Check the order form details/);
    assert.match(await alert.innerText(), /call 083 600 0152 or email support@iptone\.co\.za/);
    assert.equal(await form.locator('#name').inputValue(), 'Landline Error Check');
    assert.equal(await form.locator('#email').inputValue(), 'landline-error@example.test');
    assert.equal(await form.getByRole('button', { name: 'Complete Sign Up', exact: true }).isEnabled(), true);
  } finally {
    await page.close();
  }
});

test('landline landing page submits the selected number setup', { timeout: 60_000 }, async () => {
  const page = await openPage('/landline-deal');
  const submissions = await mockSuccessfulFormspree(page);
  try {
    const form = page.locator('form').first();
    await form.locator('#name').fill('Landing Page Browser Check');
    await form.locator('#contactNumber').fill('0105550100');
    await form.locator('#email').fill('landing@example.test');
    const areaCode = await form.locator('#landline-landing-area-code').inputValue();
    await form.locator('input[type="checkbox"]').check();

    await form.getByRole('button', { name: 'Get My Number', exact: true }).click();
    await page.getByRole('heading', { name: 'Request Sent!', exact: true }).waitFor({ state: 'visible' });
    assert.equal(submissions.length, 1);
    assert.equal(submissions[0].area_code, areaCode);
    assert.equal(submissions[0].number_setup_type, 'new');
    assert.equal(submissions[0].email, 'landing@example.test');
  } finally {
    await page.close();
  }
});

test('number porting order supports multiple numbers, annual rental, and order-level bundle pricing', { timeout: 60_000 }, async () => {
  const page = await openPage('/services/number-porting');
  const submissions: Array<{ formKey: string; fields: Record<string, string> }> = [];
  try {
    await page.getByRole('button', { name: 'Build Your Port Order', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Number Setup Order' });
    await dialog.waitFor({ state: 'visible' });
    const form = dialog.locator('form');
    const orderSummary = dialog.locator('#porting-summary-heading').locator('..');
    const monthlySummary = await orderSummary.innerText();
    assert.match(monthlySummary, /Porting \(1 × R200\)\s+R200\.00/);
    assert.match(monthlySummary, /R249\.00/);
    assert.match(monthlySummary, /Monthly recurring\s+R49\.00/);
    await form.locator('#name').fill('Number Porting Browser Check');
    await form.locator('#company').fill('Automated Test Company');
    await form.locator('#email').fill('porting@example.test');
    await form.locator('#contactNumber').fill('010555010');
    await form.getByLabel('Number to port 1').fill('010 555 012');
    await dialog.getByRole('button', { name: 'Add a number', exact: true }).click();
    await dialog.getByRole('radio', { name: /Yearly rental.*R199 per number/ }).check();
    await form.locator('#minuteBundle').selectOption('250 minutes');
    await form.locator('#terms').check();
    await form.getByRole('button', { name: 'Submit Number Order', exact: true }).click();
    assert.match(await dialog.innerText(), /Contact number must contain exactly 10 digits/);
    assert.match(await dialog.innerText(), /Enter every number you want to port/);
    await form.locator('#contactNumber').fill('0105550100');
    await form.getByLabel('Number to port 2').fill('011 555 0124');
    await form.getByRole('button', { name: 'Submit Number Order', exact: true }).click();
    assert.match(await dialog.innerText(), /Each number to port must contain exactly 10 digits/);
    await form.getByLabel('Number to port 1').fill('010 555 0123');
    await dialog.getByRole('button', { name: 'Add a number', exact: true }).click();
    await form.getByLabel('Number to port 3').fill('012 555 0125');

    const threeNumberSummary = await orderSummary.innerText();
    assert.match(threeNumberSummary, /Port 3 existing numbers/);
    assert.match(threeNumberSummary, /Porting \(3 × R150\)\s+R450\.00/);
    assert.match(threeNumberSummary, /Yearly line rental \(3 numbers\)\s+R597\.00 \/ year/);
    assert.match(threeNumberSummary, /R1,146\.00/);
    assert.match(threeNumberSummary, /Monthly recurring\s+R99\.00/);

    await dialog.getByRole('button', { name: 'Remove number 2', exact: true }).click();
    await orderSummary.getByText('Port 2 existing numbers', { exact: true }).waitFor({ state: 'visible' });
    const summary = await orderSummary.innerText();
    assert.match(summary, /Port 2 existing numbers/);
    assert.match(summary, /Porting \(2 × R200\)\s+R400\.00/);
    assert.match(summary, /Yearly line rental \(2 numbers\)\s+R398\.00 \/ year/);
    assert.match(summary, /R897\.00/);
    assert.match(summary, /Monthly recurring\s+R99\.00/);
    assert.equal(await form.getByLabel('Number to port 1').inputValue(), '010 555 0123');
    assert.equal(await form.getByLabel('Number to port 2').inputValue(), '012 555 0125');

    await page.route('**/api/order-emails/submit', async (route) => {
      const body = JSON.parse(route.request().postData() || '{}') as { formKey: string; fields: Record<string, string> };
      submissions.push(body);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ sent: true, salesSent: true, customerSent: true }),
      });
    });

    await Promise.all([
      page.waitForResponse((response) => (
        response.url().includes('/api/order-emails/submit') && response.request().method() === 'POST'
      )),
      form.getByRole('button', { name: 'Submit Number Order', exact: true }).click(),
    ]);

    assert.equal(submissions.length, 1);
    assert.equal(submissions[0].formKey, 'number-porting');
    assert.equal(submissions[0].fields.number_setup_type, 'port');
    assert.equal(submissions[0].fields.ported_numbers, '010 555 0123\n012 555 0125');
    assert.equal(submissions[0].fields.number_count, '2');
    assert.equal(submissions[0].fields.porting_fee, 'R400.00');
    assert.equal(submissions[0].fields.number_rental, 'Yearly line rental: R199.00 × 2 numbers = R398.00 per year');
    assert.equal(submissions[0].fields.minute_bundle, '250 minutes - R99.00 per month (once per order)');
    assert.equal(submissions[0].fields.total_due_now, 'R897.00');
    assert.equal(submissions[0].fields.monthly_recurring, 'R99.00');
    await dialog.getByRole('heading', { name: 'Number order received', exact: true }).waitFor({ state: 'visible' });
  } finally {
    await page.close();
  }
});

test('number porting order includes the 100-minute R49 bundle in its estimate', { timeout: 60_000 }, async () => {
  const page = await openPage('/services/number-porting');
  try {
    await page.getByRole('button', { name: 'Build Your Port Order', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Number Setup Order' });
    await dialog.waitFor({ state: 'visible' });
    await dialog.locator('#minuteBundle').selectOption('100 minutes');

    const summary = await dialog.locator('#porting-summary-heading').locator('..').innerText();
    assert.match(summary, /Minute bundle \(once per order\)\s+R49\.00 \/ month/);
    assert.match(summary, /R298\.00/);
    assert.match(summary, /Monthly recurring\s+R98\.00/);
  } finally {
    await page.close();
  }
});

test('number porting order keeps its final number and charges visible', { timeout: 60_000 }, async () => {
  const page = await openPage('/services/number-porting');
  let submitted: { formKey: string; fields: Record<string, string> } | null = null;
  await page.route('**/api/order-emails/submit', async (route) => {
    submitted = route.request().postDataJSON() as { formKey: string; fields: Record<string, string> };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ sent: true, salesSent: true, customerSent: true }),
    });
  });

  try {
    await page.getByRole('button', { name: 'Build Your Port Order', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Number Setup Order' });
    await dialog.waitFor({ state: 'visible' });
    const form = dialog.locator('form');
    const orderSummary = dialog.locator('#porting-summary-heading').locator('..');

    await form.getByLabel('Number to port 1').fill('0105550123');
    await form.locator('#minuteBundle').selectOption('250 minutes');
    await form.locator('#name').fill('Single Number Porting Check');
    await form.locator('#company').fill('Automated Test Company');
    await form.locator('#email').fill('single-port@example.test');
    await form.locator('#contactNumber').fill('0105550100');
    await form.locator('#terms').check();

    assert.equal(await form.getByLabel('Number to port 1').count(), 1);
    assert.equal(await dialog.getByRole('button', { name: 'Remove number 1' }).count(), 0);
    assert.equal(await form.locator('input[name="number_count"]').inputValue(), '1');

    const summary = await orderSummary.innerText();
    assert.match(summary, /Port 1 existing number/);
    assert.match(summary, /Porting \(1 × R200\)\s+R200\.00/);
    assert.match(summary, /Monthly line rental \(1 number\)\s+R49\.00 \/ month/);
    assert.match(summary, /Due now\s+R348\.00/);
    assert.match(summary, /Monthly recurring\s+R148\.00/);

    await Promise.all([
      page.waitForResponse((response) => (
        response.url().includes('/api/order-emails/submit') && response.request().method() === 'POST'
      )),
      form.getByRole('button', { name: 'Submit Number Order', exact: true }).click(),
    ]);

    assert.equal(submitted?.formKey, 'number-porting');
    assert.equal(submitted?.fields.number_setup_type, 'port');
    assert.equal(submitted?.fields.ported_numbers, '0105550123');
    assert.equal(submitted?.fields.number_count, '1');
    assert.equal(submitted?.fields.porting_fee, 'R200.00');
    assert.equal(submitted?.fields.once_off_fee, 'R200.00');
    assert.equal(submitted?.fields.number_rental, 'Monthly line rental: R49.00 × 1 number = R49.00 per month');
    assert.equal(submitted?.fields.line_rental_frequency, 'monthly');
    assert.equal(submitted?.fields.minute_bundle, '250 minutes - R99.00 per month (once per order)');
    assert.equal(submitted?.fields.total_due_now, 'R348.00');
    assert.equal(submitted?.fields.monthly_recurring, 'R148.00');
    await dialog.getByRole('heading', { name: 'Number order received', exact: true }).waitFor({ state: 'visible' });
  } finally {
    await page.close();
  }
});

test('number porting order clears port details and fees when switching to a new number', { timeout: 60_000 }, async () => {
  const page = await openPage('/services/number-porting');
  let submitted: { formKey: string; fields: Record<string, string> } | null = null;
  await page.route('**/api/order-emails/submit', async (route) => {
    submitted = route.request().postDataJSON() as { formKey: string; fields: Record<string, string> };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ sent: true, salesSent: true, customerSent: true }),
    });
  });

  try {
    await page.getByRole('button', { name: 'Build Your Port Order', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Number Setup Order' });
    await dialog.waitFor({ state: 'visible' });
    const form = dialog.locator('form');
    const orderSummary = dialog.locator('#porting-summary-heading').locator('..');

    await form.locator('#name').fill('New Number Switch Browser Check');
    await form.locator('#company').fill('Automated Test Company');
    await form.locator('#email').fill('new-number@example.test');
    await form.locator('#contactNumber').fill('0105550100');
    await form.locator('#minuteBundle').selectOption('250 minutes');
    await form.locator('#terms').check();
    await form.getByLabel('Number to port 1').fill('0105550123');
    await dialog.getByRole('button', { name: 'Add a number', exact: true }).click();
    await form.getByLabel('Number to port 2').fill('0115550124');

    const portSummary = await orderSummary.innerText();
    assert.match(portSummary, /Port 2 existing numbers/);
    assert.match(portSummary, /Porting \(2 × R200\)\s+R400\.00/);
    assert.match(portSummary, /Monthly line rental \(2 numbers\)\s+R98\.00 \/ month/);

    await dialog.getByRole('radio', { name: 'New number', exact: true }).check();

    const newNumberSummary = await orderSummary.innerText();
    assert.match(newNumberSummary, /Number setup\s+New number/);
    assert.doesNotMatch(newNumberSummary, /Porting/);
    assert.match(newNumberSummary, /Monthly line rental \(1 number\)\s+R49\.00 \/ month/);
    assert.match(newNumberSummary, /Due now\s+R148\.00/);
    assert.match(newNumberSummary, /Monthly recurring\s+R148\.00/);
    assert.equal(await form.locator('input[name="number_count"]').inputValue(), '1');
    assert.equal(await form.locator('input[name="ported_numbers"]').count(), 0);

    await Promise.all([
      page.waitForResponse((response) => (
        response.url().includes('/api/order-emails/submit') && response.request().method() === 'POST'
      )),
      form.getByRole('button', { name: 'Submit Number Order', exact: true }).click(),
    ]);

    assert.equal(submitted?.formKey, 'number-porting');
    assert.equal(submitted?.fields.number_setup_type, 'new');
    assert.equal(submitted?.fields.number_setup, 'New number');
    assert.equal(submitted?.fields.number_count, '1');
    assert.equal(submitted?.fields.porting_fee, 'R0.00');
    assert.equal(submitted?.fields.once_off_fee, 'R0.00');
    assert.equal(submitted?.fields.ported_numbers, '');
    assert.doesNotMatch(JSON.stringify(submitted?.fields), /0105550123|0115550124/);
    assert.equal(submitted?.fields.number_rental, 'Monthly line rental: R49.00 × 1 number = R49.00 per month');
    assert.equal(submitted?.fields.total_due_now, 'R148.00');
    assert.equal(submitted?.fields.monthly_recurring, 'R148.00');
    assert.equal(submitted?.fields._subject, 'New Number Order: 1 number');
    await dialog.getByRole('heading', { name: 'Number order received', exact: true }).waitFor({ state: 'visible' });
  } finally {
    await page.close();
  }
});

test('number porting keeps yearly rental separate after switching to one new number', { timeout: 60_000 }, async () => {
  const page = await openPage('/services/number-porting');
  let submitted: { formKey: string; fields: Record<string, string> } | null = null;
  await page.route('**/api/order-emails/submit', async (route) => {
    submitted = route.request().postDataJSON() as { formKey: string; fields: Record<string, string> };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ sent: true, salesSent: true, customerSent: true }),
    });
  });

  try {
    await page.getByRole('button', { name: 'Build Your Port Order', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Number Setup Order' });
    await dialog.waitFor({ state: 'visible' });
    const form = dialog.locator('form');
    const orderSummary = dialog.locator('#porting-summary-heading').locator('..');

    await form.locator('#name').fill('Annual New Number Switch Check');
    await form.locator('#company').fill('Automated Test Company');
    await form.locator('#email').fill('annual-new-number@example.test');
    await form.locator('#contactNumber').fill('0105550100');
    await form.locator('#minuteBundle').selectOption('250 minutes');
    await form.locator('#terms').check();
    await dialog.getByRole('radio', { name: /Yearly rental/ }).check();
    await form.getByLabel('Number to port 1').fill('0105550123');
    await dialog.getByRole('button', { name: 'Add a number', exact: true }).click();
    await form.getByLabel('Number to port 2').fill('0115550124');

    assert.match(await orderSummary.innerText(), /Yearly line rental \(2 numbers\)\s+R398\.00 \/ year/);
    assert.match(await orderSummary.innerText(), /Porting \(2 × R200\)\s+R400\.00/);

    await dialog.getByRole('radio', { name: 'New number', exact: true }).check();
    await dialog.getByText('Yearly line rental (1 number)').waitFor({ state: 'visible' });
    const newNumberSummary = await orderSummary.innerText();
    assert.match(newNumberSummary, /Number setup\s+New number/);
    assert.doesNotMatch(newNumberSummary, /Porting/);
    assert.match(newNumberSummary, /Yearly line rental \(1 number\)\s+R199\.00 \/ year/);
    assert.match(newNumberSummary, /Due now\s+R298\.00/);
    assert.match(newNumberSummary, /Monthly recurring\s+R99\.00/);
    assert.equal(await form.locator('input[name="number_count"]').inputValue(), '1');
    assert.equal(await form.locator('input[name="ported_numbers"]').count(), 0);

    await Promise.all([
      page.waitForResponse((response) => (
        response.url().includes('/api/order-emails/submit') && response.request().method() === 'POST'
      )),
      form.getByRole('button', { name: 'Submit Number Order', exact: true }).click(),
    ]);

    assert.equal(submitted?.formKey, 'number-porting');
    assert.equal(submitted?.fields.number_setup_type, 'new');
    assert.equal(submitted?.fields.number_count, '1');
    assert.equal(submitted?.fields.porting_fee, 'R0.00');
    assert.equal(submitted?.fields.once_off_fee, 'R0.00');
    assert.equal(submitted?.fields.ported_numbers, '');
    assert.doesNotMatch(JSON.stringify(submitted?.fields), /0105550123|0115550124/);
    assert.equal(submitted?.fields.number_rental, 'Yearly line rental: R199.00 × 1 number = R199.00 per year');
    assert.equal(submitted?.fields.total_due_now, 'R298.00');
    assert.equal(submitted?.fields.monthly_recurring, 'R99.00');
    await dialog.getByRole('heading', { name: 'Number order received', exact: true }).waitFor({ state: 'visible' });
  } finally {
    await page.close();
  }
});

test('number porting setup switches and submits on a phone viewport', { timeout: 90_000 }, async () => {
  const page = await openPage('/services/number-porting', [], true, 390, 844, true);
  let submitted: { formKey: string; fields: Record<string, string> } | null = null;
  await page.route('**/api/order-emails/submit', async (route) => {
    submitted = route.request().postDataJSON() as { formKey: string; fields: Record<string, string> };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ sent: true, salesSent: true, customerSent: true }),
    });
  });

  try {
    assert.equal(await page.evaluate(() => window.innerWidth), 390);
    assert.ok(await page.evaluate(() => navigator.maxTouchPoints > 0));
    await page.getByRole('button', { name: 'Build Your Port Order', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Number Setup Order' });
    await dialog.waitFor({ state: 'visible' });
    const form = dialog.locator('form');
    const orderSummary = dialog.locator('#porting-summary-heading').locator('..');

    await dialog.getByRole('radio', { name: 'Port existing number(s)' }).check();
    await dialog.getByLabel('Number to port 1').fill('0105550123');
    await dialog.getByRole('button', { name: 'Add a number', exact: true }).click();
    await dialog.getByLabel('Number to port 2').fill('0115550124');
    assert.match(await orderSummary.innerText(), /Porting \(2 × R200\)\s+R400\.00/);

    await dialog.getByRole('radio', { name: 'New number', exact: true }).check();
    await dialog.locator('#number-porting-area-code').selectOption('021');
    await form.locator('#name').fill('Phone Viewport Number Order');
    await form.locator('#company').fill('Automated Test Company');
    await form.locator('#email').fill('phone-order@example.test');
    await form.locator('#contactNumber').fill('0105550100');
    await form.locator('#minuteBundle').selectOption('250 minutes');
    await form.locator('#terms').check();

    await orderSummary.scrollIntoViewIfNeeded();
    const summaryText = await orderSummary.innerText();
    assert.match(summaryText, /Number setup\s+New number/);
    assert.doesNotMatch(summaryText, /Porting/);
    assert.match(summaryText, /Monthly line rental \(1 number\)\s+R49\.00 \/ month/);
    assert.match(summaryText, /Due now\s+R148\.00/);
    assert.match(summaryText, /Monthly recurring\s+R148\.00/);
    const summaryLayout = await orderSummary.evaluate((element) => ({
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    }));
    assert.ok(summaryLayout.scrollWidth <= summaryLayout.clientWidth + 1, 'the order summary should not overflow horizontally');
    const dialogBox = await dialog.boundingBox();
    assert.ok(dialogBox && dialogBox.x >= 0 && dialogBox.x + dialogBox.width <= 390, 'the order dialog should fit the phone width');

    await Promise.all([
      page.waitForResponse((response) => (
        response.url().includes('/api/order-emails/submit') && response.request().method() === 'POST'
      )),
      form.getByRole('button', { name: 'Submit Number Order', exact: true }).click(),
    ]);

    assert.equal(submitted?.formKey, 'number-porting');
    assert.equal(submitted?.fields.number_setup_type, 'new');
    assert.equal(submitted?.fields.number_count, '1');
    assert.equal(submitted?.fields.area_code, '021');
    assert.equal(submitted?.fields.porting_fee, 'R0.00');
    assert.equal(submitted?.fields.ported_numbers, '');
    assert.equal(submitted?.fields.total_due_now, 'R148.00');
    assert.equal(submitted?.fields.monthly_recurring, 'R148.00');
    assert.doesNotMatch(JSON.stringify(submitted?.fields), /0105550123|0115550124/);
    await dialog.getByRole('heading', { name: 'Number order received', exact: true }).waitFor({ state: 'visible' });
  } finally {
    await page.close();
  }
});

test('hosted PBX orders use shared number setup and calculate rental per ported number', { timeout: 60_000 }, async () => {
  const page = await openPage('/services/hosted-pbx/vodia');
  let submitted: Record<string, unknown> | null = null;
  await page.route('**/api/order-emails/submit', async (route) => {
    submitted = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });

  try {
    await page.getByRole('button', { name: 'Sign Up Now', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Sign Up for Vodia PBX' });
    await dialog.waitFor({ state: 'visible' });
    const form = dialog.locator('form');
    await form.locator('#name').fill('PBX Number Setup Browser Check');
    await form.locator('#company').fill('Automated Test Company');
    await form.locator('#email').fill('pbx-number@example.test');
    await form.locator('#phone').fill('0105550100');
    await form.locator('#minuteBundle').selectOption({ label: '250 minutes - R99 pm' });
    await form.locator('#numberRental').selectOption({ label: 'Monthly Line Rental - R49 Per Month' });
    await form.locator('#terms').check();
    await dialog.getByRole('radio', { name: 'Port existing number(s)' }).check();
    await dialog.getByLabel('Number to port 1').fill('0105550123');
    await dialog.getByRole('button', { name: 'Add a number', exact: true }).click();
    await dialog.getByLabel('Number to port 2').fill('0115550124');

    assert.match(await dialog.getByText('Number Rental (2 numbers)').locator('..').innerText(), /R98/);
    assert.match(await dialog.getByText('Total Due Now').locator('..').innerText(), /R686/);

    await Promise.all([
      page.waitForResponse((response) => (
        response.url().includes('/api/order-emails/submit') && response.request().method() === 'POST'
      )),
      page.waitForURL('**/pbx-signup-confirmation'),
      form.getByRole('button', { name: 'Complete Sign Up', exact: true }).click(),
    ]);

    const payload = submitted as { formKey?: string; fields?: Record<string, string> } | null;
    assert.equal(payload?.formKey, 'vodia-pbx');
    assert.equal(payload?.fields?.number_setup_type, 'port');
    assert.equal(payload?.fields?.ported_numbers, '0105550123\n0115550124');
    assert.equal(payload?.fields?.number_count, '2');
    assert.equal(payload?.fields?.line_rental_total, 'R98.00');
  } finally {
    await page.close();
  }
});

test('hosted PBX removal updates the rental summary and submitted ported numbers', { timeout: 60_000 }, async () => {
  const page = await openPage('/services/hosted-pbx/vodia');
  let submitted: { formKey?: string; fields?: Record<string, string> } | null = null;
  await page.route('**/api/order-emails/submit', async (route) => {
    submitted = route.request().postDataJSON() as { formKey?: string; fields?: Record<string, string> };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });

  try {
    await page.getByRole('button', { name: 'Sign Up Now', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Sign Up for Vodia PBX' });
    await dialog.waitFor({ state: 'visible' });
    const form = dialog.locator('form');
    await form.locator('#name').fill('PBX Ported Number Removal Browser Check');
    await form.locator('#company').fill('Automated Test Company');
    await form.locator('#email').fill('pbx-number-removal@example.test');
    await form.locator('#phone').fill('0105550100');
    await form.locator('#minuteBundle').selectOption({ label: '250 minutes - R99 pm' });
    await form.locator('#numberRental').selectOption({ label: 'Monthly Line Rental - R49 Per Month' });
    await form.locator('#terms').check();
    await dialog.getByRole('radio', { name: 'Port existing number(s)' }).check();
    await dialog.getByLabel('Number to port 1').fill('0105550123');
    for (const [index, number] of ['0115550124', '0125550125'].entries()) {
      await dialog.getByRole('button', { name: 'Add a number', exact: true }).click();
      await dialog.getByLabel(`Number to port ${index + 2}`).fill(number);
    }

    assert.match(await dialog.getByText('Number Rental (3 numbers)').locator('..').innerText(), /R147/);
    await dialog.getByRole('button', { name: 'Remove number 2', exact: true }).click();

    const remainingNumbers = dialog.locator('input[name="ported_numbers"]');
    assert.equal(await remainingNumbers.count(), 2);
    assert.equal(await dialog.getByLabel('Number to port 1').inputValue(), '0105550123');
    assert.equal(await dialog.getByLabel('Number to port 2').inputValue(), '0125550125');
    assert.equal(await form.locator('input[name="number_count"]').inputValue(), '2');
    assert.match(await dialog.getByText('Number Rental (2 numbers)').locator('..').innerText(), /R98/);
    await dialog.getByText('Number Rental (3 numbers)').waitFor({ state: 'detached' });

    await Promise.all([
      page.waitForResponse((response) => (
        response.url().includes('/api/order-emails/submit') && response.request().method() === 'POST'
      )),
      form.getByRole('button', { name: 'Complete Sign Up', exact: true }).click(),
    ]);

    assert.equal(submitted?.formKey, 'vodia-pbx');
    assert.equal(submitted?.fields?.number_setup_type, 'port');
    assert.equal(submitted?.fields?.ported_numbers, '0105550123\n0125550125');
    assert.equal(submitted?.fields?.number_count, '2');
    assert.equal(submitted?.fields?.line_rental_total, 'R98.00');
  } finally {
    await page.close();
  }
});

type HostedPbxRentalCase = {
  path: string;
  formKey: string;
  orderButton?: string | RegExp;
  dialogName?: string | RegExp;
  harnessForm?: 'uxc' | 'vpbx';
};

const hostedPbxRentalCases: HostedPbxRentalCase[] = [
  {
    path: '/services/hosted-pbx/bicom-pbx',
    orderButton: 'Sign Up Now',
    dialogName: 'Sign Up for Bicom Systems PBX',
    formKey: 'bicom-pbx',
  },
  {
    path: '/services/hosted-pbx/ucx',
    orderButton: /Select Per User/,
    dialogName: /Sign Up for UCX:/,
    formKey: 'ucx-pbx',
  },
  {
    path: '/services/hosted-pbx/vodia',
    orderButton: 'Sign Up Now',
    dialogName: 'Sign Up for Vodia PBX',
    formKey: 'vodia-pbx',
  },
  {
    path: '/services/hosted-pbx/yeastar',
    orderButton: /Select Yeastar Enterprise/,
    dialogName: /Sign Up for Yeastar:/,
    formKey: 'yeastar-pbx',
  },
  {
    path: '/tests/hosted-pbx-form-harness.html?form=uxc',
    harnessForm: 'uxc',
    formKey: 'uxc-pbx',
  },
  {
    path: '/tests/hosted-pbx-form-harness.html?form=vpbx',
    harnessForm: 'vpbx',
    formKey: 'vpbx',
  },
];

for (const product of hostedPbxRentalCases) {
  test(`${product.path} submits rental totals for multiple ported numbers`, { timeout: 90_000 }, async () => {
    for (const rental of [
      { label: 'Monthly Line Rental - R49 Per Month', expectedTotal: 98, frequency: 'monthly' },
      { label: 'Yearly Line Rental - R199 Per Year', expectedTotal: 398, frequency: 'yearly' },
    ] as const) {
      const page = await openPage(product.path);
      let submitted: { formKey?: string; fields?: Record<string, string> } | null = null;
      await page.route('**/api/order-emails/submit', async (route) => {
        submitted = route.request().postDataJSON() as { formKey?: string; fields?: Record<string, string> };
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
      });

      try {
        let scope = page.locator('body');
        if (product.harnessForm) {
          await page.locator('#root form').waitFor({ state: 'visible' });
          scope = page.locator('#root');
        } else {
          await page.getByRole('button', { name: product.orderButton! }).first().click();
          const dialog = page.getByRole('dialog', { name: product.dialogName! });
          await dialog.waitFor({ state: 'visible' });
          scope = dialog;
        }
        const form = scope.locator('form');
        await form.locator('#name').fill('PBX Multiple Number Browser Check');
        await form.locator('#email').fill('pbx-numbers@example.test');
        await form.locator('#phone').fill('0105550100');

        const minuteBundle = form.locator('#minuteBundle');
        if (await minuteBundle.count()) {
          await chooseFirstNativeOption(minuteBundle);
        }
        await form.locator('#numberRental').selectOption({ label: rental.label });
        await form.locator('#terms').check();
        await scope.getByRole('radio', { name: 'Port existing number(s)' }).check();
        await scope.getByLabel('Number to port 1').fill('0105550123');
        await scope.getByRole('button', { name: 'Add a number', exact: true }).click();
        await scope.getByLabel('Number to port 2').fill('0115550124');

        const rentalSummary = scope.getByText('Number Rental (2 numbers)').locator('..');
        assert.match(await rentalSummary.innerText(), new RegExp(`R${rental.expectedTotal}(?:\\.00)?`));

        const totalDueNow = Number((await scope.getByText('Total Due Now').locator('..').innerText())
          .match(/R([\d,]+(?:\.\d{2})?)/)?.[1].replace(/,/g, ''));
        const monthlyRecurring = Number((await scope.getByText(/Monthly Recurring:/).innerText())
          .match(/R([\d,]+(?:\.\d{2})?)/)?.[1].replace(/,/g, ''));
        assert.ok(Number.isFinite(totalDueNow), 'order summary should show a numeric total due now');
        assert.ok(Number.isFinite(monthlyRecurring), 'order summary should show a numeric monthly recurring total');
        assert.equal(
          totalDueNow - monthlyRecurring,
          400 + (rental.frequency === 'yearly' ? rental.expectedTotal : 0),
          'yearly rental is due now but is not part of monthly recurring charges',
        );

        await Promise.all([
          page.waitForResponse((response) => (
            response.url().includes('/api/order-emails/submit') && response.request().method() === 'POST'
          )),
          form.getByRole('button', { name: 'Complete Sign Up', exact: true }).click(),
        ]);

        const payload = submitted;
        assert.equal(payload?.formKey, product.formKey);
        assert.equal(payload?.fields?.number_setup_type, 'port');
        assert.equal(payload?.fields?.ported_numbers, '0105550123\n0115550124');
        assert.equal(payload?.fields?.number_count, '2');
        assert.equal(Number(payload?.fields?.line_rental_total?.replace(/[^\d.]/g, '')), rental.expectedTotal);
        assert.equal(Number(payload?.fields?.total_due_now?.replace(/[^\d.]/g, '')), totalDueNow);
        assert.equal(Number(payload?.fields?.monthly_recurring?.replace(/[^\d.]/g, '')), monthlyRecurring);
      } finally {
        await page.close();
      }
    }
  });
}

const hostedPbxNumberSetupChangeCases: HostedPbxRentalCase[] = [
  ...hostedPbxRentalCases,
];

for (const product of hostedPbxNumberSetupChangeCases) {
  test(`${product.path} updates rental after repeated number setup switches`, { timeout: 90_000 }, async () => {
    for (const rental of [
      { label: 'Monthly Line Rental - R49 Per Month', expectedTotal: 49, frequency: 'monthly' },
      { label: 'Yearly Line Rental - R199 Per Year', expectedTotal: 199, frequency: 'yearly' },
    ] as const) {
      const page = await openPage(product.path);
      let submitted: { formKey?: string; fields?: Record<string, string> } | null = null;
      await page.route('**/api/order-emails/submit', async (route) => {
        submitted = route.request().postDataJSON() as { formKey?: string; fields?: Record<string, string> };
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
      });

      try {
        let scope = page.locator('body');
        if (product.harnessForm) {
          await page.locator('#root form').waitFor({ state: 'visible' });
          scope = page.locator('#root');
        } else {
          await page.getByRole('button', { name: product.orderButton! }).first().click();
          const dialog = page.getByRole('dialog', { name: product.dialogName! });
          await dialog.waitFor({ state: 'visible' });
          scope = dialog;
        }

        const form = scope.locator('form');
        await form.locator('#name').fill('PBX Number Setup Change Browser Check');
        await form.locator('#email').fill('pbx-number-change@example.test');
        await form.locator('#phone').fill('0105550100');
        const minuteBundle = form.locator('#minuteBundle');
        if (await minuteBundle.count()) await chooseFirstNativeOption(minuteBundle);
        await form.locator('#numberRental').selectOption({ label: rental.label });
        await form.locator('#terms').check();
        await scope.getByRole('radio', { name: 'Port existing number(s)' }).check();
        await scope.getByLabel('Number to port 1').fill('0105550123');
        for (const [index, number] of ['0115550124', '0125550125'].entries()) {
          await scope.getByRole('button', { name: 'Add a number', exact: true }).click();
          await scope.getByLabel(`Number to port ${index + 2}`).fill(number);
        }

        const threeNumberRental = scope.getByText('Number Rental (3 numbers)').locator('..');
        assert.match(await threeNumberRental.innerText(), new RegExp(`R${rental.expectedTotal * 3}(?:\\.00)?`));
        assert.equal(await form.locator('input[name="number_count"]').inputValue(), '3');

        await scope.getByRole('radio', { name: 'New number', exact: true }).check();
        const oneNumberRental = scope.getByText('Number Rental (1 number)').locator('..');
        assert.match(await oneNumberRental.innerText(), new RegExp(`R${rental.expectedTotal}(?:\\.00)?`));
        assert.equal(await form.locator('input[name="number_count"]').inputValue(), '1');

        await scope.getByRole('radio', { name: 'Port existing number(s)' }).check();
        assert.equal(await form.locator('input[name="number_count"]').inputValue(), '3');
        assert.equal(await scope.locator('input[name="ported_numbers"]').count(), 3);
        assert.deepEqual(
          await Promise.all([
            scope.getByLabel('Number to port 1').inputValue(),
            scope.getByLabel('Number to port 2').inputValue(),
            scope.getByLabel('Number to port 3').inputValue(),
          ]),
          ['0105550123', '0115550124', '0125550125'],
        );
        assert.match(
          await scope.getByText('Number Rental (3 numbers)').locator('..').innerText(),
          new RegExp(`R${rental.expectedTotal * 3}(?:\\.00)?`),
        );

        await scope.getByRole('radio', { name: 'New number', exact: true }).check();
        assert.equal(await form.locator('input[name="number_count"]').inputValue(), '1');
        assert.equal(await scope.locator('input[name="ported_numbers"]').count(), 0);
        assert.match(
          await scope.getByText('Number Rental (1 number)').locator('..').innerText(),
          new RegExp(`R${rental.expectedTotal}(?:\\.00)?`),
        );

        const totalDueNow = Number((await scope.getByText('Total Due Now').locator('..').innerText())
          .match(/R([\d,]+(?:\.\d{2})?)/)?.[1].replace(/,/g, ''));
        const monthlyRecurring = Number((await scope.getByText(/Monthly Recurring:/).innerText())
          .match(/R([\d,]+(?:\.\d{2})?)/)?.[1].replace(/,/g, ''));
        assert.ok(Number.isFinite(totalDueNow), 'order summary should show a numeric total due now');
        assert.ok(Number.isFinite(monthlyRecurring), 'order summary should show a numeric monthly recurring total');
        assert.equal(
          totalDueNow - monthlyRecurring,
          rental.frequency === 'yearly' ? rental.expectedTotal : 0,
          'yearly rental is due now but is not part of monthly recurring charges',
        );

        await Promise.all([
          page.waitForResponse((response) => (
            response.url().includes('/api/order-emails/submit') && response.request().method() === 'POST'
          )),
          form.getByRole('button', { name: 'Complete Sign Up', exact: true }).click(),
        ]);

        assert.equal(submitted?.formKey, product.formKey);
        assert.equal(submitted?.fields?.number_setup_type, 'new');
        assert.equal(submitted?.fields?.number_setup, 'New number');
        assert.equal(submitted?.fields?.ported_numbers, '');
        assert.equal(submitted?.fields?.number_count, '1');
        assert.equal(Number(submitted?.fields?.line_rental_total?.replace(/[^\d.]/g, '')), rental.expectedTotal);
        assert.equal(Number(submitted?.fields?.total_due_now?.replace(/[^\d.]/g, '')), totalDueNow);
        assert.equal(Number(submitted?.fields?.monthly_recurring?.replace(/[^\d.]/g, '')), monthlyRecurring);
      } finally {
        await page.close();
      }
    }
  });
}

const hostedPbxDuplicateCases = [
  ...hostedPbxPages,
  {
    path: '/tests/hosted-pbx-form-harness.html?form=uxc',
    harnessForm: 'uxc',
  },
  {
    path: '/tests/hosted-pbx-form-harness.html?form=vpbx',
    harnessForm: 'vpbx',
  },
];

for (const product of hostedPbxDuplicateCases) {
  test(`${product.path} blocks an order with duplicate ported numbers`, { timeout: 90_000 }, async () => {
    const page = await openPage(product.path);
    let orderEmailSubmissions = 0;
    let fallbackSubmissions = 0;

    await page.route('**/api/order-emails/submit', async (route) => {
      orderEmailSubmissions += 1;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });
    await page.route(formSubmissionRoute, async (route) => {
      if (route.request().method() === 'POST') fallbackSubmissions += 1;
      await route.fulfill({ status: 200, body: 'Intercepted test submission' });
    });

    try {
      let scope = page.locator('body');
      if ('harnessForm' in product) {
        await page.locator('#root form').waitFor({ state: 'visible' });
        scope = page.locator('#root');
      } else {
        await page.getByRole('button', { name: product.orderButton }).first().click();
        const dialog = page.locator(`#${product.modalId} [role="dialog"]`);
        await dialog.waitFor({ state: 'visible' });
        scope = dialog;
      }

      const form = scope.locator('form').first();
      await fillRequiredHostedPbxForm(form, 'harnessForm' in product);
      await scope.getByRole('radio', { name: 'Port existing number(s)' }).check();
      await scope.getByLabel('Number to port 1').fill('010 555 0123');
      await scope.getByRole('button', { name: 'Add a number', exact: true }).click();
      await scope.getByLabel('Number to port 2').fill('0105550123');

      await form.locator('button[type="submit"]').click();

      await scope.getByRole('alert').getByText('Each number to port must be unique.').waitFor({ state: 'visible' });
      await page.waitForTimeout(100);
      assert.equal(orderEmailSubmissions, 0, 'duplicate numbers must not send an order email');
      assert.equal(fallbackSubmissions, 0, 'duplicate numbers must not send a fallback form submission');
    } finally {
      await page.close();
    }
  });
}

test('Mobile CLI order dropdowns select a range and bundle before submitting', { timeout: 60_000 }, async () => {
  const page = await openPage('/services/mobile-cli');
  const submissions = await mockSuccessfulFormspree(page);
  try {
    const rangePricing = await page.locator('#cli-options').innerText();
    assert.match(rangePricing, /R89/);
    assert.doesNotMatch(rangePricing, /R49/);
    await page.getByRole('button', { name: 'Choose Your CLI Range', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Sign Up for Mobile CLI' });
    await dialog.waitFor({ state: 'visible' });
    const form = dialog.locator('form');

    const cliRange = await chooseFirstNativeOption(form.locator('#cliRange'));
    const minuteBundle = await chooseFirstNativeOption(form.locator('#minuteBundle'));
    await form.locator('#name').fill('Mobile CLI Browser Check');
    await form.locator('#company').fill('Automated Test Company');
    await form.locator('#email').fill('mobile-cli@example.test');
    await form.locator('#contactNumber').fill('0105550100');
    await form.locator('#cliQty').fill('1');
    await dialog.getByText('Monthly Recurring: R138.00', { exact: true }).waitFor({ state: 'visible' });
    await form.locator('#terms').check();

    await form.getByRole('button', { name: 'Complete Sign Up', exact: true }).click();
    await dialog.getByRole('heading', { name: 'Request Received!', exact: true }).waitFor({ state: 'visible' });
    assert.equal(submissions.length, 1);
    assert.equal(submissions[0].cliRange, cliRange);
    assert.equal(submissions[0].cli_range, cliRange);
    assert.equal(submissions[0].minuteBundle, minuteBundle);
  } finally {
    await page.close();
  }
});

test('SIP trunk order dropdowns select channel and bundle before submitting', { timeout: 60_000 }, async () => {
  const page = await openPage('/services/sip-trunks');
  const submissions = await mockSuccessfulFormspree(page);
  try {
    await page.getByRole('button', { name: 'Choose Monthly', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Sign Up for SIP Trunks: Monthly Plan' });
    await dialog.waitFor({ state: 'visible' });
    const form = dialog.locator('form');

    const channels = await chooseFirstNativeOption(form.locator('#channels'));
    const minuteBundle = await chooseFirstNativeOption(form.locator('#minuteBundle'));
    await form.locator('#name').fill('SIP Trunk Browser Check');
    await form.locator('#company').fill('Automated Test Company');
    await form.locator('#email').fill('sip-trunks@example.test');
    await form.locator('#phone').fill('0105550100');
    await form.locator('#terms').check();

    await form.getByRole('button', { name: 'Complete Sign Up', exact: true }).click();
    await dialog.getByRole('heading', { name: 'Thank you!', exact: true }).waitFor({ state: 'visible' });
    assert.equal(submissions.length, 1);
    assert.equal(submissions[0].channels, channels);
    assert.equal(submissions[0].minuteBundle, minuteBundle);
    assert.equal(submissions[0].plan_selection, 'Monthly Plan (R99)');
  } finally {
    await page.close();
  }
});

test('MTN data SIM delivery province dropdown submits a complete new-SIM order', { timeout: 60_000 }, async () => {
  const page = await openPage('/connectivity/data-sim/mtn');
  const submissions = await mockSuccessfulFormspree(page);
  try {
    await page.getByRole('button', { name: 'Order Now' }).first().click();
    const dialog = page.getByRole('dialog').last();
    await dialog.waitFor({ state: 'visible' });
    const form = dialog.locator('form');

    await form.locator('#name').fill('MTN Data SIM Browser Check');
    await form.locator('#phone').fill('0105550100');
    await form.locator('#email').fill('mtn-sim@example.test');
    await form.locator('#streetAddress').fill('10 Example Street');
    await form.locator('#suburb').fill('Hatfield');
    await form.locator('#city').fill('Pretoria');
    await form.locator('#postalCode').fill('0083');
    const province = await chooseNativeOptionByLabel(form.locator('#province'), 'Gauteng');
    await form.locator('#terms').check();

    await form.getByRole('button', { name: 'Submit Order', exact: true }).click();
    await dialog.getByRole('heading', { name: 'Thank You!', exact: true }).waitFor({ state: 'visible' });
    assert.equal(submissions.length, 1);
    assert.equal(submissions[0].province, province);
    assert.equal(submissions[0].order_type, 'New SIM Card');
    assert.ok(submissions[0].plan_selection);
  } finally {
    await page.close();
  }
});

test('wholesale application volume dropdown submits with the application', { timeout: 60_000 }, async () => {
  const page = await openPage('/partners/wholesale');
  const submissions = await mockSuccessfulFormspree(page);
  try {
    const form = page.locator('#wholesale-application-form form');
    await form.waitFor({ state: 'visible' });
    await form.locator('#companyName').fill('Automated Test Company');
    await form.locator('#contactName').fill('Wholesale Browser Check');
    await form.locator('#email').fill('wholesale@example.test');
    await form.locator('#phone').fill('0105550100');
    const monthlyMinutes = await chooseFirstNativeOption(form.locator('#monthlyMinutes'));
    await form.locator('#businessDescription').fill('Automated check for wholesale partner application.');
    await form.locator('#privacy').check();

    await form.getByRole('button', { name: 'Submit Application', exact: true }).click();
    await page.getByRole('heading', { name: 'Application Received!', exact: true }).waitFor({ state: 'visible' });
    assert.equal(submissions.length, 1);
    assert.equal(submissions[0].monthlyMinutes, monthlyMinutes);
    assert.equal(submissions[0].contactName, 'Wholesale Browser Check');
  } finally {
    await page.close();
  }
});

test('wholesale WhatsApp buttons retain their prefilled messages', { timeout: 60_000 }, async () => {
  const cases = [
    {
      path: '/partners/wholesale',
      serviceText: '*New Wholesale Partner Application*',
      fill: async (form: import('playwright-core').Locator) => {
        await form.locator('#companyName').fill('WhatsApp Test Company');
        await form.locator('#contactName').fill('WhatsApp Browser Check');
        await form.locator('#email').fill('whatsapp@example.test');
        await form.locator('#phone').fill('0105550100');
        await form.locator('[name="whatsapp_number"]').fill('0836000152');
        await form.locator('#website').fill('https://example.test');
        await chooseFirstNativeOption(form.locator('#monthlyMinutes'));
        await form.locator('#businessDescription').fill('Checking the personalized WhatsApp link.');
        await form.locator('#privacy').check();
      },
      expectedMessageText: '*Company:* WhatsApp Test Company',
    },
    {
      path: '/partners/wholesale/billing-platform',
      serviceText: '*New Service Inquiry: VoIP Billing Platform Demo*',
      fill: async (form: import('playwright-core').Locator) => {
        await form.locator('#name').fill('WhatsApp Browser Check');
        await form.locator('#company').fill('WhatsApp Test Company');
        await form.locator('#email').fill('whatsapp@example.test');
        await form.locator('#phone').fill('0105550100');
        await form.locator('#whatsapp_number').fill('0836000152');
        await form.locator('#message').fill('Please arrange a platform demo for our business.');
        await form.locator('#privacy').check();
      },
      expectedMessageText: '*Name:* WhatsApp Browser Check',
    },
    {
      path: '/partners/wholesale/voice-rates',
      serviceText: '*New Service Inquiry: Wholesale Rate Sheet Request*',
      fill: async (form: import('playwright-core').Locator) => {
        await form.locator('#name').fill('WhatsApp Browser Check');
        await form.locator('#company').fill('WhatsApp Test Company');
        await form.locator('#email').fill('whatsapp@example.test');
        await form.locator('#phone').fill('0105550100');
        await form.locator('#whatsapp_number').fill('0836000152');
        await form.locator('#message').fill('Please send the current wholesale rate sheet.');
        await chooseFirstNativeOption(form.locator('#tier'));
        await form.locator('#privacy').check();
      },
      expectedMessageText: '*Name:* WhatsApp Browser Check',
    },
  ];

  for (const scenario of cases) {
    const page = await openPage(scenario.path, [], true, 1280, 900, false, async (page) => {
      await page.addInitScript({
        content: `window.open = (url) => {
          window.__openedWhatsApp = String(url);
          return null;
        };`,
      });
    });
    try {
      const form = page.locator('form').last();
      await form.waitFor({ state: 'visible' });
      await scenario.fill(form);
      await form.getByRole('link', { name: 'WhatsApp', exact: true }).click();

      const openedUrl = await page.evaluate(() => window.__openedWhatsApp);
      assert.ok(openedUrl, `${scenario.path} should open WhatsApp`);
      const whatsappUrl = new URL(openedUrl);
      assert.equal(whatsappUrl.origin, 'https://wa.me');
      const message = whatsappUrl.searchParams.get('text') || '';
      assert.ok(message.includes(scenario.serviceText), `${scenario.path} should retain its message subject`);
      assert.ok(message.includes(scenario.expectedMessageText), `${scenario.path} should include the entered contact details`);
    } finally {
      await page.close();
    }
  }
});

test('wholesale application, demo, and rate sheet submit without JavaScript', { timeout: 60_000 }, async () => {
  const cases = [
    {
      path: '/partners/wholesale',
      expectedSubject: 'New Wholesale Partner Application: New applicant',
      expectedFallbackMessage: "Hi, I'm interested in becoming a wholesale partner with IPT One.",
      fill: async (form: import('playwright-core').Locator) => {
        await form.locator('#companyName').fill('No JavaScript Telecoms');
        await form.locator('#contactName').fill('No JavaScript Applicant');
        await form.locator('#email').fill('no-js@example.test');
        await form.locator('#phone').fill('0105550100');
        await form.locator('[name="whatsapp_number"]').fill('0836000152');
        await form.locator('#website').fill('https://example.test');
        await chooseFirstNativeOption(form.locator('#monthlyMinutes'));
        await form.locator('#businessDescription').fill('Wholesale application submitted with JavaScript disabled.');
        await form.locator('#privacy').check();
      },
      submitLabel: 'Submit Application',
      expectedFields: ['companyName', 'contactName', 'email', 'phone', 'whatsapp_number', 'website', 'monthlyMinutes', 'businessDescription', 'privacy'],
    },
    {
      path: '/partners/wholesale/billing-platform',
      expectedSubject: 'New Service Inquiry: VoIP Billing Platform Demo',
      expectedFallbackMessage: "Hi, I'm interested in a VoIP Billing Platform demo.",
      fill: async (form: import('playwright-core').Locator) => {
        await form.locator('#name').fill('No JavaScript Applicant');
        await form.locator('#company').fill('No JavaScript Telecoms');
        await form.locator('#email').fill('no-js@example.test');
        await form.locator('#phone').fill('0105550100');
        await form.locator('#whatsapp_number').fill('0836000152');
        await form.locator('#message').fill('Please arrange a platform demo for our business.');
        await form.locator('#privacy').check();
      },
      submitLabel: 'Get a Quote',
      expectedFields: ['name', 'company', 'email', 'phone', 'whatsapp_number', 'message', 'privacy'],
    },
    {
      path: '/partners/wholesale/voice-rates',
      expectedSubject: 'New Service Inquiry: Wholesale Rate Sheet Request',
      expectedFallbackMessage: "Hi, I'd like to request the wholesale voice rate sheet.",
      fill: async (form: import('playwright-core').Locator) => {
        await form.locator('#name').fill('No JavaScript Applicant');
        await form.locator('#company').fill('No JavaScript Telecoms');
        await form.locator('#email').fill('no-js@example.test');
        await form.locator('#phone').fill('0105550100');
        await form.locator('#whatsapp_number').fill('0836000152');
        await form.locator('#message').fill('Please send the current wholesale rate sheet.');
        await chooseFirstNativeOption(form.locator('#tier'));
        await form.locator('#privacy').check();
      },
      submitLabel: 'Get a Quote',
      expectedFields: ['name', 'company', 'email', 'phone', 'whatsapp_number', 'message', 'tier', 'privacy'],
    },
  ];

  for (const scenario of cases) {
    const page = await openPage(scenario.path, [], false);
    let body = '';
    try {
      const form = page.locator('form').filter({ has: page.locator('button[type="submit"]') }).last();
      await form.waitFor({ state: 'visible' });
      assert.equal(await form.getAttribute('action'), FORMSPREE_ENDPOINT);
      assert.equal(await form.getAttribute('method'), 'POST');
      const fallbackUrl = new URL(
        await form.getByRole('link', { name: 'WhatsApp', exact: true }).getAttribute('href') || '',
      );
      assert.equal(fallbackUrl.origin, 'https://wa.me');
      assert.equal(fallbackUrl.pathname, '/27836000152');
      assert.equal(
        fallbackUrl.searchParams.get('text'),
        scenario.expectedFallbackMessage,
        `${scenario.path} should provide a page-specific WhatsApp greeting without JavaScript`,
      );
      await page.route(formSubmissionRoute, async (route) => {
        body = route.request().postData() || '';
        await route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: '<!doctype html><title>Request received</title><h1>Request received</h1>',
        });
      });
      await scenario.fill(form);
      await Promise.all([
        page.waitForRequest((request) => request.url() === formSubmissionUrl && request.method() === 'POST'),
        form.getByRole('button', { name: scenario.submitLabel, exact: true }).click(),
      ]);
      const submitted = new URLSearchParams(body);
      assert.equal(submitted.get('_subject'), scenario.expectedSubject);
      for (const field of scenario.expectedFields) assert.ok(submitted.get(field), `${field} should be submitted`);
      assert.equal(submitted.get('email'), 'no-js@example.test');
      await page.getByRole('heading', { name: 'Request received', exact: true }).waitFor({ state: 'visible' });
    } finally {
      await page.close();
    }
  }
});

test('service inquiry forms keep the sales WhatsApp link without JavaScript', { timeout: 45_000 }, async () => {
  for (const path of ['/services/voip-solutions', '/services/call-center/bpo']) {
    const page = await openPage(path, [], false);
    try {
      const form = page.locator('form').filter({
        has: page.locator('a[href^="https://wa.me/"]'),
      }).last();
      await form.waitFor({ state: 'visible' });

      const whatsappLink = form.getByRole('link', { name: 'WhatsApp', exact: true });
      const whatsappUrl = new URL(await whatsappLink.getAttribute('href') || '');
      assert.equal(whatsappUrl.origin, 'https://wa.me', `${path} should link directly to WhatsApp`);
      assert.equal(whatsappUrl.pathname, '/27836000152', `${path} should use the sales number`);
    } finally {
      await page.close();
    }
  }
});

test('service navigation still changes pages after hydration', { timeout: 45_000 }, async () => {
  const page = await openPage('/services/sip-trunks');
  try {
    await page.getByRole('button', { name: 'Services', exact: true }).click();
    await page.getByRole('banner').getByRole('button', { name: 'VoIP Solutions', exact: true }).click();
    await page.waitForURL(`${baseUrl}/services/voip-solutions`);
    await page.getByRole('heading', { level: 1, name: 'Enterprise VoIP Solutions.', exact: true })
      .waitFor({ state: 'visible' });
  } finally {
    await page.close();
  }
});

test('Durban city links load the server-rendered guide instead of the SPA not-found page', { timeout: 60_000 }, async () => {
  const entryPoints = [
    {
      source: '/services/landline-numbers/locations',
      linkName: /Landline number information for Durban/,
    },
    {
      source: '/locations/kwazulu-natal',
      linkName: /Landline number guide for Durban/,
    },
    {
      source: '/locations/kwazulu-natal',
      linkName: /Open landline number guide for Durban/,
    },
  ];

  for (const entryPoint of entryPoints) {
    const page = await openPage(entryPoint.source);
    try {
      await page.getByRole('link', { name: entryPoint.linkName }).click();
      await page.waitForURL(`${baseUrl}/services/landline-numbers/durban`);
      const cityHeading = page.locator('#city-title');
      await cityHeading.waitFor({ state: 'visible' });
      assert.equal((await cityHeading.innerText()).replace(/\s+/g, ' '), 'A local voice for Durban.');
      assert.equal(await page.getByRole('heading', { name: '404 Page Not Found' }).count(), 0);
    } finally {
      await page.close();
    }
  }
});

for (const product of hostedPbxPages) {
  test(`${product.path} renders and hydrates its page and sign-up form`, { timeout: 45_000 }, async () => {
    const hydrationErrors: string[] = [];
    const page = await openPage(product.path, hydrationErrors);

    try {
      await page.getByRole('heading', { level: 1, name: product.heading, exact: true })
        .waitFor({ state: 'visible' });
      await page.getByRole('banner').waitFor({ state: 'visible' });
      assert.equal(
        await page.getByRole('link', { name: 'Open the sign-up form' }).count(),
        0,
        'the no-script link should not change the JavaScript-enabled page',
      );

      const forms = page.locator('form');
      await forms.first().waitFor({ state: 'attached' });
      assert.ok(await forms.count() >= 1, 'the server-rendered page should include its sign-up form');
      await page.getByRole('button', { name: product.orderButton }).first().click();

      const signUpForm = forms.last();
      const name = signUpForm.locator('#name');
      await name.waitFor({ state: 'visible' });
      await name.fill('Hosted PBX Browser Check');
      assert.equal(await name.inputValue(), 'Hosted PBX Browser Check');
      assert.deepEqual(hydrationErrors, [], 'the page should hydrate without browser errors');
    } finally {
      await page.close();
    }
  });
}

for (const product of hostedPbxPages) {
  test(`${product.path} dropdowns open and its order submits`, { timeout: 60_000 }, async () => {
    const page = await openPage(product.path, [], true, 1280, 900, false, captureUmamiEvents);
    const submissions: Record<string, unknown>[] = [];

    await page.route(formSubmissionRoute, async (route) => {
      if (route.request().method() === 'OPTIONS') {
        await route.fulfill({
          status: 204,
          headers: {
            'access-control-allow-origin': '*',
            'access-control-allow-methods': 'POST, OPTIONS',
            'access-control-allow-headers': 'Accept, Content-Type',
          },
        });
        return;
      }
      const body = route.request().postData();
      submissions.push(body ? JSON.parse(body) as Record<string, unknown> : {});
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ ok: true }),
      });
    });

    try {
      await page.getByRole('button', { name: product.orderButton }).first().click();
      const modal = page.locator(`#${product.modalId} [role="dialog"]`);
      await modal.waitFor({ state: 'visible' });
      const form = modal.locator('form').first();
      await form.waitFor({ state: 'visible' });

      const nativeSelects = await form.locator('select:visible').all();
      const customDropdowns = await form.locator('button[role="combobox"]:visible').all();
      assert.ok(nativeSelects.length + customDropdowns.length > 0, 'the order form should expose dropdown controls');

      const selectedValues: string[] = [];
      for (const select of nativeSelects) {
        const before = await select.inputValue();
        await select.click();
        const nativeMenu = page.getByRole('listbox').last();
        await nativeMenu.waitFor({ state: 'visible' });
        await select.press('Escape');
        await nativeMenu.waitFor({ state: 'hidden' });
        await modal.waitFor({ state: 'visible' });
        await select.click();
        await nativeMenu.waitFor({ state: 'visible' });
        await select.press('ArrowDown');
        await select.press('Enter');
        await nativeMenu.waitFor({ state: 'hidden' });
        const selected = await select.inputValue();
        assert.ok(selected && selected !== before, 'the native dropdown should select an option after a click');
        selectedValues.push(selected);
      }

      for (const dropdown of customDropdowns) {
        await dropdown.click();
        assert.equal(await dropdown.getAttribute('aria-expanded'), 'true', 'the custom dropdown should open');
        const listbox = page.getByRole('listbox').last();
        await listbox.waitFor({ state: 'visible' });
        const option = listbox.getByRole('option').first();
        const selected = (await option.innerText()).trim();
        assert.ok(selected, 'the open dropdown should contain a selectable option');
        await option.click();
        assert.equal(await dropdown.getAttribute('aria-expanded'), 'false', 'choosing an option should close the dropdown');
        assert.ok((await dropdown.innerText()).includes(selected), 'the selected option should appear in the control');
        selectedValues.push(selected);
      }

      for (const input of await form.locator('input[required]').all()) {
        const type = await input.getAttribute('type');
        if (type === 'checkbox') {
          await input.check();
        } else if (type === 'radio') {
          if (await input.getAttribute('name') === 'number_setup_type' && await input.getAttribute('value') === 'new') {
            await input.check();
          }
        } else if (type === 'number') {
          await input.fill((await input.getAttribute('min')) || '1');
        } else if (type === 'tel') {
          await input.fill('0105550100');
        } else if (type === 'email') {
          await input.fill('pbx-browser@example.test');
        } else {
          await input.fill('PBX Browser Test');
        }
      }
      for (const textarea of await form.locator('textarea[required]').all()) {
        await textarea.fill('Automated order form test');
      }

      await form.locator('button[type="submit"]').click();
      await page.waitForURL(`${baseUrl}${PBX_SIGNUP_CONFIRMATION_PATH}`);
      await page.getByRole('heading', {
        name: 'Thank you — we received your request.',
        exact: true,
      }).waitFor({ state: 'visible' });
      await page.getByText(
        'Your details have been sent to IPT One. Our team will review your request and contact you shortly.',
        { exact: true },
      ).waitFor({ state: 'visible' });
      await page.waitForFunction('window.__umamiEvents?.length >= 1');
      assert.deepEqual(
        await page.evaluate(() => (window as any).__umamiEvents),
        [{ name: 'pbx_signup_completed', data: null }],
        'successful sign-ups should send one event without customer or form data',
      );
      assert.equal(submissions.length, 1, 'the test order should be sent once');
      assert.ok(submissions[0].name, 'the submitted order should include the customer name');
      assert.equal(submissions[0].email, 'pbx-browser@example.test');
      assert.ok(submissions[0].plan_selection, 'the submitted order should include its selected plan');
      for (const value of selectedValues) {
        assert.ok(JSON.stringify(submissions[0]).includes(value), `the selected dropdown value "${value}" should be submitted`);
      }
    } finally {
      await page.close();
    }
  });
}

for (const product of hostedPbxPages) {
  test(`${product.path} sends only one request after repeated submits`, { timeout: 60_000 }, async () => {
    const page = await openPage(product.path);
    const delayedRequest = await mockDelayedFormspree(page);

    try {
      await page.getByRole('button', { name: product.orderButton }).first().click();
      const modal = page.locator(`#${product.modalId} [role="dialog"]`);
      await modal.waitFor({ state: 'visible' });
      const form = modal.locator('form').first();
      await fillRequiredHostedPbxForm(form);

      const submitButton = form.locator('button[type="submit"]');
      const requestStarted = page.waitForRequest((request) => (
        request.url().includes('/api/order-emails/submit') && request.method() === 'POST'
      ));
      await submitButton.click();
      await requestStarted;

      assert.equal(await submitButton.isDisabled(), true, 'the submit control should stay disabled while the request is pending');
      assert.equal(await submitButton.innerText(), 'Submitting...', 'the form should show its submitting state');

      await form.evaluate((element) => {
        for (let attempt = 0; attempt < 5; attempt += 1) {
          element.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        }
      });
      await page.waitForTimeout(100);

      assert.equal(delayedRequest.submissions.length, 1, 'rapid repeated submits must not send duplicate enquiries');
      assert.equal(await submitButton.isDisabled(), true, 'the submitting state should remain active until the request resolves');
      assert.equal(await submitButton.innerText(), 'Submitting...');

      delayedRequest.releaseResponse();
      await page.waitForURL(`${baseUrl}${PBX_SIGNUP_CONFIRMATION_PATH}`);
      assert.equal(delayedRequest.submissions.length, 1, 'only one enquiry should be sent after the response resolves');
    } finally {
      delayedRequest.releaseResponse();
      await page.close();
    }
  });
}

for (const product of hostedPbxPages) {
  test(`${product.path} keeps failed JavaScript signup on the form`, { timeout: 60_000 }, async () => {
    const page = await openPage(product.path, [], true, 1280, 900, false, captureUmamiEvents);
    const submissions = await mockFailedFormspree(page);
    try {
      await page.getByRole('button', { name: product.orderButton }).first().click();
      const modal = page.locator(`#${product.modalId} [role="dialog"]`);
      await modal.waitFor({ state: 'visible' });
      const form = modal.locator('form').first();
      await fillRequiredHostedPbxForm(form);
      await form.locator('button[type="submit"]').click();

      const error = modal.getByRole('alert');
      await error.getByText(/something went wrong/i).waitFor({ state: 'visible' });
      assert.equal(page.url(), `${baseUrl}${product.path}`, 'a rejected request must not navigate to confirmation');
      assert.equal(submissions.length, 1, 'the failed test submission should be attempted once');
      assert.equal(
        await page.getByRole('heading', { name: 'Thank you — we received your request.', exact: true }).count(),
        0,
        'a rejected request must not show the branded success confirmation',
      );
      assert.deepEqual(
        await page.evaluate(() => (window as any).__umamiEvents),
        [],
        'failed sign-ups must not send a completion event',
      );
    } finally {
      await page.close();
    }
  });
}

for (const product of hostedPbxPages) {
  test(`${product.path} signup dialog supports keyboard navigation`, { timeout: 45_000 }, async () => {
    const page = await openPage(product.path);
    try {
      const trigger = page.getByRole('button', { name: product.orderButton }).first();
      await trigger.focus();
      await page.keyboard.press('Enter');

      const modal = page.locator(`#${product.modalId} [role="dialog"]`);
      await modal.waitFor({ state: 'visible' });
      assert.equal(await modal.getAttribute('aria-modal'), 'true');
      const labelledTitle = await modal.evaluate((element) => {
        const titleId = element.getAttribute('aria-labelledby');
        return titleId ? element.ownerDocument.getElementById(titleId)?.textContent?.trim() : null;
      });
      assert.ok(labelledTitle, 'the dialog should announce a title');
      assert.equal(
        await modal.evaluate((element) => element.contains(document.activeElement)),
        true,
        'opening the dialog should move focus inside it',
      );

      const focusable = modal.locator(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      const first = focusable.first();
      const last = focusable.last();
      await page.keyboard.press('Shift+Tab');
      assert.equal(
        await last.evaluate((element) => element === document.activeElement),
        true,
        'Shift+Tab from the first control should wrap to the last control',
      );
      await page.keyboard.press('Tab');
      assert.equal(
        await first.evaluate((element) => element === document.activeElement),
        true,
        'Tab from the last control should wrap to the first control',
      );

      await page.keyboard.press('Escape');
      await modal.waitFor({ state: 'hidden' });
      assert.equal(
        await trigger.evaluate((element) => element === document.activeElement),
        true,
        'closing the dialog should return focus to its trigger',
      );
    } finally {
      await page.close();
    }
  });
}

for (const product of hostedPbxPages) {
  test(`${product.path} signup dialog stays usable on a phone viewport`, { timeout: 60_000 }, async () => {
    const page = await openPage(product.path, [], true, 390, 844, true);
    try {
      assert.equal(await page.evaluate(() => window.innerWidth), 390);
      assert.ok(await page.evaluate(() => navigator.maxTouchPoints > 0), 'the page should use touch-capable mobile emulation');

      const trigger = page.getByRole('button', { name: product.orderButton }).first();
      await trigger.focus();
      await trigger.click();

      const modal = page.locator(`#${product.modalId} [role="dialog"]`);
      await modal.waitFor({ state: 'visible' });
      assert.equal(await modal.getAttribute('aria-modal'), 'true');
      const closeButton = modal.getByRole('button', { name: 'Close modal', exact: true });
      await closeButton.waitFor({ state: 'visible' });

      const controls = modal.locator('input:not([type="hidden"]), select, textarea, button:not([disabled])');
      const controlCount = await controls.count();
      assert.ok(controlCount > 2, 'the order dialog should expose its form controls and submit action');

      for (let index = 0; index < controlCount; index += 1) {
        const control = controls.nth(index);
        await control.scrollIntoViewIfNeeded();
        await control.focus();
        const box = await control.boundingBox();
        assert.ok(box, `control ${index + 1} should remain visible and reachable while scrolling`);
        assert.ok(box.y >= 0 && box.y + box.height <= 844, `control ${index + 1} should fit within the phone viewport`);
      }

      const firstTextInput = modal.locator('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"])').first();
      await firstTextInput.focus();
      await firstTextInput.fill('Phone viewport check');
      await page.setViewportSize({ width: 390, height: 560 });
      await firstTextInput.scrollIntoViewIfNeeded();
      const focusedInputBox = await firstTextInput.boundingBox();
      assert.ok(focusedInputBox, 'a focused field should stay reachable after the viewport is shortened');
      assert.ok(
        focusedInputBox.y >= 0 && focusedInputBox.y + focusedInputBox.height <= 560,
        'the focused field should remain visible in the reduced-height viewport',
      );

      await modal.evaluate((element) => { element.scrollTop = element.scrollHeight; });
      await closeButton.waitFor({ state: 'visible' });
      const closeBox = await closeButton.boundingBox();
      assert.ok(closeBox && closeBox.y >= 0 && closeBox.y + closeBox.height <= 560, 'the sticky close control should remain reachable after scrolling');
      await closeButton.click();
      await modal.waitFor({ state: 'hidden' });
      assert.equal(
        await trigger.evaluate((element) => element === document.activeElement),
        true,
        'closing on a phone viewport should return focus to the sign-up trigger',
      );
    } finally {
      await page.close();
    }
  });
}

for (const product of hostedPbxPages) {
  test(`${product.path} requires JavaScript to submit an order`, { timeout: 45_000 }, async () => {
    const page = await openPage(product.path, [], false);

    try {
      await page.getByRole('heading', { level: 1, name: product.heading, exact: true })
        .waitFor({ state: 'visible' });
      const fallbackLink = page.getByRole('link', { name: 'Open the sign-up form' });
      await fallbackLink.waitFor({ state: 'visible' });
      await fallbackLink.click();

      const modal = page.locator(`#${product.modalId}`);
      await modal.waitFor({ state: 'visible' });
      const form = modal.locator('form').first();
      await form.waitFor({ state: 'visible' });
      assert.equal(await form.getAttribute('action'), '/api/order-emails/no-script');
      assert.equal(await form.getAttribute('method'), 'POST');

      for (const input of await form.locator('input[required]').all()) {
        const type = await input.getAttribute('type');
        if (type === 'checkbox') {
          await input.check();
        } else if (type === 'radio') {
          if (await input.getAttribute('name') === 'number_setup_type' && await input.getAttribute('value') === 'new') {
            await input.check();
          }
        } else if (type === 'number') {
          await input.fill((await input.getAttribute('min')) || '1');
        } else if (type === 'tel') {
          await input.fill('0105550100');
        } else if (type === 'email') {
          await input.fill('pbx-nojs@example.test');
        } else {
          await input.fill('No JavaScript Browser Check');
        }
      }
      for (const select of await form.locator('select[required]').all()) {
        await chooseFirstNativeOption(select);
      }

      const rejectedResponse = page.waitForResponse(
        (response) => response.url().includes('/api/order-emails/no-script') && response.request().method() === 'POST',
      );
      await form.locator('button[type="submit"]').click();
      const response = await rejectedResponse;
      assert.equal(response.status(), 405);
      await page.getByRole('heading', { name: 'JavaScript is required to submit this order', exact: true }).waitFor({ state: 'visible' });
      await page.getByText('Your order was not submitted.', { exact: false }).waitFor({ state: 'visible' });
      assert.equal(await page.getByRole('heading', { name: 'Thank you — we received your request.', exact: true }).count(), 0);
    } finally {
      await page.close();
    }
  });
}

for (const product of wholesalePbxPages) {
  test(`${product.path} hydrates with a usable wholesale enquiry form`, { timeout: 45_000 }, async () => {
    const hydrationErrors: string[] = [];
    const page = await openPage(product.path, hydrationErrors);

    try {
      await page.getByRole('heading', { level: 1, name: product.heading, exact: true })
        .waitFor({ state: 'visible' });
      await page.getByRole('banner').waitFor({ state: 'visible' });

      const form = page.locator('form').first();
      await form.waitFor({ state: 'attached' });
      assert.equal(await page.locator('form').count(), 1);
      const name = form.locator('#name');
      await name.fill('Wholesale PBX Browser Check');
      assert.equal(await name.inputValue(), 'Wholesale PBX Browser Check');
      assert.deepEqual(hydrationErrors, [], 'the page should hydrate without browser errors');
    } finally {
      await page.close();
    }
  });
}

for (const product of wholesalePbxPages) {
  test(`${product.path} keeps its quote form usable on phones and tablets`, { timeout: 45_000 }, async () => {
    for (const width of [320, 375, 768]) {
      const page = await openPage(product.path, [], true, width);
      try {
        const form = page.locator('form').first();
        await form.waitFor({ state: 'visible' });

        const pageWidth = await page.evaluate(() => ({
          viewport: window.innerWidth,
          document: document.documentElement.scrollWidth,
        }));
        assert.ok(
          pageWidth.document <= pageWidth.viewport,
          `the page should not scroll horizontally at ${width}px (document is ${pageWidth.document}px)`,
        );

        await form.scrollIntoViewIfNeeded();
        const formBounds = await form.boundingBox();
        assert.ok(formBounds, 'the quote form should remain visible');
        assert.ok(
          formBounds.width >= Math.min(width - 80, 500),
          `the quote form should have enough usable width at ${width}px`,
        );

        const name = form.locator('#name');
        await name.fill(`Mobile quote check ${width}`);
        assert.equal(await name.inputValue(), `Mobile quote check ${width}`);
        await form.locator('#privacy').check();
        assert.equal(await form.locator('#privacy').isChecked(), true);

        const quoteButton = form.getByRole('button', { name: 'Get a Quote' });
        const buttonBounds = await quoteButton.boundingBox();
        assert.ok(
          buttonBounds && buttonBounds.width >= Math.min(width - 100, 240),
          `the quote button should be easy to tap at ${width}px`,
        );
        assert.ok(buttonBounds.x >= 0 && buttonBounds.x + buttonBounds.width <= width);
      } finally {
        await page.close();
      }
    }
  });
}

for (const wholesale of wholesalePages) {
  test(`${wholesale.path} hydrates and its internal navigation works`, { timeout: 45_000 }, async () => {
    const hydrationErrors: string[] = [];
    const page = await openPage(wholesale.path, hydrationErrors);

    try {
      await page.getByRole('heading', { level: 1, name: wholesale.heading, exact: true })
        .waitFor({ state: 'visible' });
      await page.getByRole('banner').waitFor({ state: 'visible' });

      if (wholesale.path === '/partners/wholesale') {
        await page.getByRole('heading', { name: 'Voice Termination', exact: true })
          .locator('xpath=../..')
          .getByRole('button', { name: 'Explore' })
          .click();
      } else {
        await page.getByRole('navigation', { name: 'Breadcrumb' })
          .getByRole('link', { name: wholesale.linkName, exact: true })
          .click();
      }

      await page.waitForURL(`${baseUrl}${wholesale.destination}`);
      await page.getByRole('heading', { level: 1, name: wholesale.destinationHeading, exact: true })
        .waitFor({ state: 'visible' });
      assert.deepEqual(hydrationErrors, [], 'the page should hydrate without browser errors');
    } finally {
      await page.close();
    }
  });
}

test('services overview is server-rendered and hydrates through its route', { timeout: 45_000 }, async () => {
  const response = await fetch(`${baseUrl}/services`);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(
    html,
    /<div\b(?=[^>]*\bid=["']root["'])[^>]*>[\s\S]*?<h1\b/i,
    'the services route should server-render its heading inside the React root',
  );

  const page = await openPage('/services');
  try {
    await page.locator('h1').first().waitFor({ state: 'visible' });
    await page.getByRole('banner').waitFor({ state: 'visible' });
  } finally {
    await page.close();
  }
});
