import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright-core';
import { FORMSPREE_ENDPOINT, PBX_SIGNUP_CONFIRMATION_URL } from '../config';

const baseUrl = (process.env.SSR_TEST_BASE_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');
const appOrigin = new URL(baseUrl).origin;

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
    path: '/services/hosted-pbx/vitalpbx',
    heading: 'Unified Communications, Simplified.',
    orderButton: 'Sign Up Now',
    modalId: 'vitalpbx-signup-modal',
  },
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
    path: '/partners/wholesale/vitalpbx-multi-tenant',
    heading: 'Build Your VoIP Empire with VitalPBX Carrier',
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
) => {
  const page = await browser.newPage({
    viewport: { width: viewportWidth, height: 900 },
    javaScriptEnabled,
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
  await page.goto(`${baseUrl}${pathname}`, { waitUntil: 'load', timeout: 30_000 });
  return page;
};

for (const service of servicePages) {
  test(`${service.path} hydrates with its page content and controls`, { timeout: 45_000 }, async () => {
    const page = await openPage(service.path);
    try {
      await page.getByRole('heading', { level: 1, name: service.heading, exact: true })
        .waitFor({ state: 'visible' });
      await page.getByRole('banner').waitFor({ state: 'visible' });

      if (service.hasForm) {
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
      assert.equal(await new URL(await form.getAttribute('action') || '', baseUrl).href, FORMSPREE_ENDPOINT);

      await page.route(FORMSPREE_ENDPOINT, async (route) => {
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
        await packageField.selectOption({ label: request.package });
      } else {
        await packageField.fill(request.package);
      }

      await Promise.all([
        page.waitForRequest((sentRequest) => (
          sentRequest.url() === FORMSPREE_ENDPOINT && sentRequest.method() === 'POST'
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
      const packageField = form.locator('[name="package"]');
      if (await packageField.evaluate((element) => element.tagName === 'SELECT')) {
        await packageField.selectOption({ label: product.package });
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

test('Telkom One plan order validates, accepts details, and submits the selected plan', { timeout: 45_000 }, async () => {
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
    await dialog.locator('#province').selectOption('Gauteng');
    await form.getByRole('button', { name: 'Submit Order', exact: true }).click();
    await dialog.getByText('Email address is invalid.', { exact: true }).waitFor({ state: 'visible' });

    await dialog.locator('#email').fill('telkom-one@example.invalid');
    await dialog.locator('#terms').check();

    await page.route(FORMSPREE_ENDPOINT, async (route) => {
      const request = route.request();
      submissions.push({
        method: request.method(),
        body: request.postData() || '',
      });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '{"ok":true}',
      });
    });

    await Promise.all([
      page.waitForRequest((request) => (
        request.url() === FORMSPREE_ENDPOINT && request.method() === 'POST'
      )),
      form.getByRole('button', { name: 'Submit Order', exact: true }).click(),
    ]);

    assert.equal(submissions.length, 1);
    assert.equal(submissions[0].method, 'POST');
    const body = JSON.parse(submissions[0].body) as Record<string, string>;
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
  test(`${product.path} exposes its signup form without JavaScript`, { timeout: 45_000 }, async () => {
    const page = await openPage(product.path, [], false);
    let submissionBody = '';
    await page.route(FORMSPREE_ENDPOINT, async (route) => {
      submissionBody = route.request().postData() ?? '';
      const submittedFields = new URLSearchParams(submissionBody);
      const redirectPath = new URL(PBX_SIGNUP_CONFIRMATION_URL).pathname;
      if (submittedFields.get('_next') === PBX_SIGNUP_CONFIRMATION_URL) {
        await route.fulfill({
          status: 302,
          headers: { Location: `${baseUrl}${redirectPath}` },
        });
        return;
      }
      await route.fulfill({
        status: 422,
        contentType: 'text/html',
        body: '<!doctype html><title>Test failure</title><h1>Test failure</h1>',
      });
    });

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
      assert.equal(await form.getAttribute('action'), FORMSPREE_ENDPOINT);
      assert.equal(await form.getAttribute('method'), 'POST');
      assert.equal(await form.locator('input[name="_next"]').inputValue(), PBX_SIGNUP_CONFIRMATION_URL);

      for (const input of await form.locator('input[required]').all()) {
        const type = await input.getAttribute('type');
        if (type === 'checkbox') {
          await input.check();
        } else if (type === 'number') {
          await input.fill((await input.getAttribute('min')) || '1');
        } else if (type === 'email') {
          await input.fill('pbx-nojs@example.test');
        } else {
          await input.fill('No JavaScript Browser Check');
        }
      }
      for (const select of await form.locator('select[required]').all()) {
        await select.selectOption({ index: 1 });
      }

      const submission = page.waitForRequest(
        (request) => request.url() === FORMSPREE_ENDPOINT && request.method() === 'POST',
      );
      await form.locator('button[type="submit"]').click();
      const request = await submission;
      assert.equal(request.method(), 'POST');

      const submittedFields = new URLSearchParams(submissionBody || request.postData() || '');
      assert.ok(submittedFields.get('plan_selection'), 'the selected plan should be submitted');
      assert.ok(submittedFields.get('_subject'), 'the enquiry subject should be submitted');
      assert.equal(submittedFields.get('name'), 'No JavaScript Browser Check');
      assert.equal(submittedFields.get('email'), 'pbx-nojs@example.test');
      assert.equal(submittedFields.get('phone'), 'No JavaScript Browser Check');
      assert.equal(submittedFields.get('accepted_terms'), 'yes');
      assert.equal(submittedFields.get('_next'), PBX_SIGNUP_CONFIRMATION_URL);
      assert.ok(submittedFields.get('areaCode'), 'the selected area code should be submitted');
      assert.ok(submittedFields.get('minuteBundle'), 'the selected minute bundle should be submitted');
      assert.ok(submittedFields.get('numberRental'), 'the selected rental option should be submitted');

      const confirmationPath = new URL(PBX_SIGNUP_CONFIRMATION_URL).pathname;
      await page.waitForURL(`${baseUrl}${confirmationPath}`);
      await page.getByRole('heading', {
        level: 1,
        name: 'Thank you — we received your request.',
        exact: true,
      }).waitFor({ state: 'visible' });
      await page.getByRole('link', { name: 'Return to the IPT One website' }).waitFor({ state: 'visible' });
    } finally {
      await page.close();
    }
  });
}

test('a failed no-JavaScript PBX submission does not show the confirmation page', { timeout: 45_000 }, async () => {
  const page = await openPage('/services/hosted-pbx/vitalpbx', [], false);
  await page.route(FORMSPREE_ENDPOINT, async (route) => {
    await route.fulfill({
      status: 422,
      contentType: 'text/html',
      body: '<!doctype html><title>Test failure</title><h1>Test failure</h1>',
    });
  });

  try {
    await page.getByRole('link', { name: 'Open the sign-up form' }).click();
    const form = page.locator('#vitalpbx-signup-modal form').first();
    for (const input of await form.locator('input[required]').all()) {
      const type = await input.getAttribute('type');
      if (type === 'checkbox') await input.check();
      else if (type === 'number') await input.fill((await input.getAttribute('min')) || '1');
      else if (type === 'email') await input.fill('pbx-failure@example.test');
      else await input.fill('Failed Submission Check');
    }
    for (const select of await form.locator('select[required]').all()) {
      await select.selectOption({ index: 1 });
    }

    const failedResponse = page.waitForNavigation({ waitUntil: 'domcontentloaded' });
    await form.locator('button[type="submit"]').click();
    await failedResponse;
    assert.doesNotMatch(page.url(), /pbx-signup-confirmation/);
    await page.getByRole('heading', { name: 'Test failure', exact: true }).waitFor({ state: 'visible' });
    assert.equal(
      await page.getByRole('heading', { name: 'Thank you — we received your request.', exact: true }).count(),
      0,
    );
  } finally {
    await page.close();
  }
});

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

test('unselected service routes still hydrate through their lazy client route', { timeout: 45_000 }, async () => {
  const response = await fetch(`${baseUrl}/services`);
  assert.equal(response.status, 200);
  const root = /<div\b(?=[^>]*\bid=["']root["'])[^>]*>([\s\S]*?)<\/div>/i.exec(await response.text());
  assert.equal(root?.[1]?.trim(), '', 'the unselected route should not be server-rendered');

  const page = await openPage('/services');
  try {
    await page.locator('h1').first().waitFor({ state: 'visible' });
    await page.getByRole('banner').waitFor({ state: 'visible' });
  } finally {
    await page.close();
  }
});
