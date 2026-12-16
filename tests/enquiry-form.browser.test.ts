import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Locator, type Page } from 'playwright-core';
import { FORMSPREE_ENDPOINT } from '../config';

const baseUrl = (process.env.SSR_TEST_BASE_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');
const appOrigin = new URL(baseUrl).origin;
const formEndpoint = new URL(FORMSPREE_ENDPOINT, baseUrl);

type FormScenario = {
  label: string;
  path: string;
  submitButton: string;
  successText: string;
  errorText: string;
  kind?: 'contact' | 'referral' | 'coverage' | 'service';
  formIndex?: number;
  homepage?: boolean;
  address?: boolean;
  serviceVariant?: 'callCenter' | 'bpo' | 'numberRotation' | 'tier';
  expectedPayload?: Record<string, string>;
};

const scenarios: FormScenario[] = [
  {
    label: 'homepage business number request',
    path: '/',
    submitButton: 'Get My Number',
    successText: 'Request Received!',
    errorText: "We couldn't send your request. Please try again or contact us directly.",
    homepage: true,
  },
  {
    label: 'Hosted PBX enquiry',
    path: '/services/hosted-pbx',
    submitButton: 'Get a Quote',
    successText: 'Thank you!',
    errorText: 'Something went wrong. Please try again or contact us directly.',
  },
  {
    label: 'Tarana Wireless enquiry',
    path: '/connectivity/tarana-wireless',
    submitButton: 'Get a Quote',
    successText: 'Thank you!',
    errorText: 'Something went wrong. Please try again or contact us directly.',
    address: true,
  },
  {
    label: 'Contact page enquiry',
    path: '/contact',
    submitButton: 'Send Email',
    successText: 'Your message has been sent successfully. We will get back to you shortly.',
    errorText: 'Something went wrong. Please try again or contact us directly.',
    kind: 'contact',
  },
  {
    label: 'Contact page referral',
    path: '/contact',
    submitButton: 'Send Referral',
    successText: 'Referral Sent!',
    errorText: "We couldn't send your referral. Please try again.",
    kind: 'referral',
    formIndex: 1,
    expectedPayload: {
      referrer_name: 'Browser Test User',
      referrer_email: 'browser-test@example.invalid',
    },
  },
  {
    label: 'Fiber home coverage check',
    path: '/connectivity/fiber-internet/home',
    submitButton: 'Check Availability',
    successText: 'Request Received!',
    errorText: 'Something went wrong. Please try again.',
    kind: 'coverage',
  },
  {
    label: 'Wholesale rate sheet request',
    path: '/partners/wholesale/voice-rates',
    submitButton: 'Get a Quote',
    successText: 'Thank you!',
    errorText: 'Something went wrong. Please try again or contact us directly.',
    kind: 'service',
    serviceVariant: 'tier',
  },
  {
    label: 'Wholesale billing platform demo',
    path: '/partners/wholesale/billing-platform',
    submitButton: 'Get a Quote',
    successText: 'Thank you!',
    errorText: 'Something went wrong. Please try again or contact us directly.',
    kind: 'service',
  },
  {
    label: 'Number rotation quote',
    path: '/services/number-rotation',
    submitButton: 'Get a Quote',
    successText: 'Thank you!',
    errorText: 'Something went wrong. Please try again or contact us directly.',
    kind: 'service',
    serviceVariant: 'numberRotation',
  },
  {
    label: 'Call centre quote',
    path: '/services/call-center-solutions',
    submitButton: 'Get a Quote',
    successText: 'Thank you!',
    errorText: 'Something went wrong. Please try again or contact us directly.',
    kind: 'service',
    serviceVariant: 'callCenter',
  },
  {
    label: 'BPO contact centre quote',
    path: '/services/call-center/bpo',
    submitButton: 'Get a Quote',
    successText: 'Thank you!',
    errorText: 'Something went wrong. Please try again or contact us directly.',
    kind: 'service',
    serviceVariant: 'bpo',
  },
];

let browser: Browser;

before(async () => {
  const response = await fetch(baseUrl).catch((error: unknown) => {
    throw new Error(`Cannot reach ${baseUrl}; start the application before running test:forms.`, { cause: error });
  });
  assert.equal(response.status, 200, 'the running application should return HTTP 200');

  const executablePath = process.env.CHROMIUM_PATH || '/repl/tools/bin/chromium';
  browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
});

after(async () => {
  await browser?.close();
});

const attachSafeFormspreeMock = async (
  page: Page,
  result: 'success' | 'failure',
  requests: { method: string; payload?: Record<string, unknown> }[],
) => {
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (url.origin === appOrigin && url.pathname === '/api/order-emails/submit') {
      const submitted = request.postData() ? JSON.parse(request.postData()!) as { fields?: Record<string, unknown> } : {};
      requests.push({ method: request.method(), payload: submitted.fields || submitted as Record<string, unknown> });
      await route.fulfill({
        status: result === 'success' ? 200 : 502,
        contentType: 'application/json',
        body: JSON.stringify(result === 'success'
          ? { sent: true, salesSent: true, customerSent: true }
          : { error: 'Test-only email delivery failure' }),
      });
      return;
    }

    if (url.origin === formEndpoint.origin && url.pathname === formEndpoint.pathname) {
      const postData = request.postData() || '';
      let payload: Record<string, unknown> | undefined;
      try {
        payload = JSON.parse(postData) as Record<string, unknown>;
      } catch {
        payload = Object.fromEntries(new URLSearchParams(postData).entries());
      }
      requests.push({ method: request.method(), payload });
      await route.fulfill({
        status: result === 'success' ? 200 : 500,
        contentType: 'application/json',
        body: JSON.stringify(result === 'success' ? { ok: true } : { errors: [{ message: 'Test-only failure' }] }),
      });
      return;
    }

    if (url.origin === appOrigin || url.protocol === 'data:' || url.protocol === 'blob:') {
      await route.continue();
      return;
    }

    // Block all other external traffic so tests cannot submit or leak data.
    await route.abort();
  });
};

const openForm = async (
  scenario: FormScenario,
  result: 'success' | 'failure',
  requests: { method: string; payload?: Record<string, unknown> }[],
) => {
  const page = await browser.newPage();
  await page.addInitScript(`
    window.addEventListener('iptone:order-whatsapp-verification', (event) => {
      const detail = event.detail;
      if (!detail) return;
      detail.accepted = true;
      detail.resolve({ whatsappNumber: '0105550100', verificationToken: 'test-whatsapp-verification-token-000000000000' });
      event.stopImmediatePropagation();
    });
  `);
  await attachSafeFormspreeMock(page, result, requests);
  await page.goto(`${baseUrl}${scenario.path}`, { waitUntil: 'load', timeout: 30_000 });
  const form = page.locator('form').nth(scenario.formIndex ?? 0);
  await form.waitFor({ state: 'visible' });
  return { page, form };
};

const chooseNativeOption = async (select: Locator) => {
  const before = await select.inputValue();
  await select.click();
  const listbox = select.page().getByRole('listbox').last();
  await listbox.waitFor({ state: 'visible' });
  await select.press('ArrowDown');
  await select.press('Enter');
  await listbox.waitFor({ state: 'hidden' });
  const selected = await select.inputValue();
  assert.ok(selected, 'clicking and choosing a dropdown option should set a value');
  assert.notEqual(selected, before, 'the dropdown selection should change');
  return selected;
};

const chooseCustomOption = async (page: Page, control: Locator, label: string) => {
  await control.click();
  assert.equal(await control.getAttribute('aria-expanded'), 'true');
  const listbox = page.getByRole('listbox').last();
  await listbox.waitFor({ state: 'visible' });
  await listbox.getByRole('option', { name: label, exact: true }).click();
  assert.equal(await control.getAttribute('aria-expanded'), 'false');
  assert.ok((await control.innerText()).includes(label));
};

const fillValidForm = async (
  page: Page,
  form: Locator,
  scenario: FormScenario,
): Promise<Record<string, string>> => {
  const selectedFields: Record<string, string> = {};

  if (scenario.kind === 'contact') {
    await form.locator('#name').fill('Browser Test User');
    await form.locator('#email').fill('browser-test@example.invalid');
    await form.locator('#phone').fill('0105550100');
    await form.locator('#whatsapp_number').fill('0836000152');
    selectedFields.whatsapp_number = '0836000152';
    await chooseCustomOption(page, form.getByRole('combobox'), 'Hosted PBX');
    selectedFields.interest = 'Hosted PBX';
    await form.locator('#message').fill('Please contact me about hosted PBX services.');
    await form.locator('#privacy').check();
    return selectedFields;
  }

  if (scenario.kind === 'referral') {
    await form.locator('#yourName').fill('Browser Test User');
    await form.locator('#yourEmail').fill('browser-test@example.invalid');
    await form.locator('#yourWhatsapp').fill('0105550100');
    selectedFields.referrer_whatsapp = '0105550100';
    await form.locator('#friendName').fill('Browser Test Friend');
    await form.locator('#friendEmail').fill('friend-test@example.invalid');
    await form.locator('#friendWhatsapp').fill('0105550101');
    selectedFields.friend_whatsapp = '0105550101';
    return selectedFields;
  }

  if (scenario.kind === 'coverage') {
    await form.locator('#name').fill('Browser Test User');
    await form.locator('#company').fill('Automated Test Company');
    await form.locator('#email').fill('browser-test@example.invalid');
    await form.locator('#telephone').fill('0105550100');
    await form.locator('#whatsapp_number').fill('0836000152');
    selectedFields.whatsapp_number = '0836000152';
    await form.locator('#streetAddress').fill('10 Example Street');
    await form.locator('#suburb').fill('Hatfield');
    await form.locator('#city').fill('Pretoria');
    await form.locator('#postalCode').fill('0083');
    const dropdowns = form.getByRole('combobox');
    await chooseCustomOption(page, dropdowns.nth(0), 'Gauteng');
    await chooseCustomOption(page, dropdowns.nth(1), 'Home / Residential');
    selectedFields.province = 'Gauteng';
    selectedFields.premisesType = 'Home / Residential';
    await form.locator('#privacy').check();
    return selectedFields;
  }

  await form.locator('#name').fill('Browser Test User');
  await form.locator('#company').fill('Automated Test Company');
  await form.locator('#email').fill('browser-test@example.invalid');

  if (scenario.homepage) {
    await form.locator('#contactNumber').fill('0105550100');
    selectedFields.whatsapp_number = '0105550100';
    selectedFields.area_code = await chooseNativeOption(form.locator('#home-landline-area-code'));
    selectedFields.minuteBundle = await chooseNativeOption(form.locator('#minuteBundle'));
    const rentalSelect = form.locator('#numberRental');
    const rentalOptions = (await rentalSelect.locator('option').allTextContents()).map((option) => option.trim());
    assert.deepEqual(rentalOptions, [
      'Select Rental Option...',
      'Monthly Line Rental - R49 Per Month',
      'Yearly Line Rental - R199 Per Year',
    ]);
    selectedFields.numberRental = await chooseNativeOption(rentalSelect);
    await form.locator('#terms').check();
  } else {
    await form.locator('#phone').fill('0105550100');
    await form.locator('#whatsapp_number').fill('0836000152');
    selectedFields.whatsapp_number = '0836000152';
    if (scenario.address) {
      await form.locator('#streetAddress').fill('10 Example Street');
      await form.locator('#suburb').fill('Hatfield');
      await form.locator('#city').fill('Pretoria');
      await chooseCustomOption(page, form.getByRole('combobox'), 'Gauteng');
      await form.locator('#postalCode').fill('0083');
      selectedFields.province = 'Gauteng';
    }
    const serviceSelects = {
      callCenter: ['extensions', 'minutes', 'mobileCli', 'numberRotation'],
      bpo: ['agents', 'minutes', 'mobileCli', 'numberRotation'],
      numberRotation: ['numberRotationPackage'],
      tier: ['tier'],
    } as const;
    if (scenario.serviceVariant) {
      for (const id of serviceSelects[scenario.serviceVariant]) {
        selectedFields[id] = await chooseNativeOption(form.locator(`#${id}`));
      }
    }
    await form.locator('#message').fill('Please contact me about this service.');
    await form.locator('#privacy').check();
  }
  return selectedFields;
};

for (const scenario of scenarios) {
  test(`${scenario.label}: required fields block empty submissions`, { timeout: 45_000 }, async () => {
    const requests: { method: string; payload?: Record<string, unknown> }[] = [];
    const { page, form } = await openForm(scenario, 'success', requests);
    try {
      await form.getByRole('button', { name: scenario.submitButton, exact: true }).click();
      if (scenario.kind === 'referral') {
        assert.equal(await form.evaluate((element) => (element as HTMLFormElement).checkValidity()), false);
      } else if (scenario.kind === 'contact') {
        await page.getByText('Name is required.', { exact: true }).waitFor({ state: 'visible' });
        await page.getByText('Please select your interest.', { exact: true }).waitFor({ state: 'visible' });
        await page.getByText('Message is required.', { exact: true }).waitFor({ state: 'visible' });
        await page.getByText('You must accept the privacy policy.', { exact: true }).waitFor({ state: 'visible' });
      } else if (scenario.kind === 'coverage') {
        await page.getByText('Name is required.', { exact: true }).waitFor({ state: 'visible' });
        await page.getByText('Please select a province.', { exact: true }).waitFor({ state: 'visible' });
        await page.getByText('Please select a premises type.', { exact: true }).waitFor({ state: 'visible' });
        await page.getByText('You must accept the privacy policy.', { exact: true }).waitFor({ state: 'visible' });
      } else if (scenario.serviceVariant) {
        await page.getByText('Name is required.', { exact: true }).waitFor({ state: 'visible' });
        if (scenario.serviceVariant === 'tier') {
          await page.getByText('Please select a volume tier.', { exact: true }).waitFor({ state: 'visible' });
        } else if (scenario.serviceVariant === 'numberRotation') {
          await page.getByText('Please select a package.', { exact: true }).waitFor({ state: 'visible' });
        } else if (scenario.serviceVariant === 'callCenter') {
          await page.getByText('Please select the number of extensions.', { exact: true }).waitFor({ state: 'visible' });
          await page.getByText('Please select the estimated monthly minutes.', { exact: true }).waitFor({ state: 'visible' });
        } else {
          await page.getByText('Please select the number of agents / seats.', { exact: true }).waitFor({ state: 'visible' });
          await page.getByText('Please select the estimated monthly minutes.', { exact: true }).waitFor({ state: 'visible' });
        }
      } else if (scenario.homepage) {
        await page.getByText('Name is required.', { exact: true }).waitFor({ state: 'visible' });
        await page.getByText('Company name is required.', { exact: true }).waitFor({ state: 'visible' });
        await page.getByText('Email is required.', { exact: true }).waitFor({ state: 'visible' });
        await page.getByText('Contact number is required.', { exact: true }).waitFor({ state: 'visible' });
        await page.getByText('Please select a minute bundle.', { exact: true }).waitFor({ state: 'visible' });
        await page.getByText('Please select a rental option.', { exact: true }).waitFor({ state: 'visible' });
        await page.getByText('You must accept the terms and conditions.', { exact: true }).waitFor({ state: 'visible' });
      } else {
        await page.getByText('Name is required.', { exact: true }).waitFor({ state: 'visible' });
        await page.getByText('Company name is required.', { exact: true }).waitFor({ state: 'visible' });
        await page.getByText('Email is required.', { exact: true }).waitFor({ state: 'visible' });
        await page.getByText('Phone number is required.', { exact: true }).waitFor({ state: 'visible' });
        await page.getByText('You must accept the privacy policy.', { exact: true }).waitFor({ state: 'visible' });
        if (scenario.address) {
          await page.getByText('Street address is required.', { exact: true }).waitFor({ state: 'visible' });
          await page.getByText('Please select a province.', { exact: true }).waitFor({ state: 'visible' });
        }
      }
      assert.equal(requests.length, 0, 'validation errors must not call Formspree');
    } finally {
      await page.close();
    }
  });

  for (const result of ['success', 'failure'] as const) {
    test(`${scenario.label}: Formspree ${result} response shows the right result`, { timeout: 45_000 }, async () => {
      const requests: { method: string; payload?: Record<string, unknown> }[] = [];
      const { page, form } = await openForm(scenario, result, requests);
      try {
        const selectedFields = await fillValidForm(page, form, scenario);
        await form.getByRole('button', { name: scenario.submitButton, exact: true }).click();
        await page.getByText(result === 'success' ? scenario.successText : scenario.errorText, { exact: true })
          .waitFor({ state: 'visible' });

        assert.equal(requests.length, 1, 'only the intercepted test request should be sent');
        assert.equal(requests[0].method, 'POST');
        const expectedPayload = scenario.expectedPayload ?? {
          name: 'Browser Test User',
          email: 'browser-test@example.invalid',
        };
        for (const [field, value] of Object.entries(expectedPayload)) {
          assert.equal(requests[0].payload?.[field], value, `the ${field} field should be submitted`);
        }
        for (const [field, value] of Object.entries(selectedFields)) {
          assert.equal(requests[0].payload?.[field], value, `the selected ${field} value should be submitted`);
        }
      } finally {
        await page.close();
      }
    });
  }
}
