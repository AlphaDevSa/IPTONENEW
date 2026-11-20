import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Locator, type Page } from 'playwright-core';
import { FORMSPREE_ENDPOINT } from '../config';

const baseUrl = (process.env.SSR_TEST_BASE_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');
const appOrigin = new URL(baseUrl).origin;
const formEndpoint = new URL(FORMSPREE_ENDPOINT);

type FormScenario = {
  label: string;
  path: string;
  submitButton: string;
  successText: string;
  errorText: string;
  homepage?: boolean;
  address?: boolean;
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
    label: 'Dedicated 5G enquiry',
    path: '/connectivity/dedicated-5g',
    submitButton: 'Get a Quote',
    successText: 'Thank you!',
    errorText: 'Something went wrong. Please try again or contact us directly.',
    address: true,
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

    if (url.origin === formEndpoint.origin && url.pathname === formEndpoint.pathname) {
      if (request.method() === 'OPTIONS') {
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

      const payload = request.postData() ? JSON.parse(request.postData()!) as Record<string, unknown> : undefined;
      requests.push({ method: request.method(), payload });
      await route.fulfill({
        status: result === 'success' ? 200 : 500,
        contentType: 'application/json',
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-methods': 'POST, OPTIONS',
          'access-control-allow-headers': 'Accept, Content-Type',
        },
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
  await attachSafeFormspreeMock(page, result, requests);
  await page.goto(`${baseUrl}${scenario.path}`, { waitUntil: 'load', timeout: 30_000 });
  const form = page.locator('form').first();
  await form.waitFor({ state: 'visible' });
  return { page, form };
};

const fillValidForm = async (page: Page, form: Locator, scenario: FormScenario) => {
  await form.locator('#name').fill('Browser Test User');
  await form.locator('#company').fill('Automated Test Company');
  await form.locator('#email').fill('browser-test@example.invalid');

  if (scenario.homepage) {
    await form.locator('#contactNumber').fill('0105550100');
    await form.locator('#areaCode').selectOption('012');
    await form.locator('#minuteBundle').selectOption('250 minutes');
    await form.locator('#numberRental').selectOption('Monthly Line Rental - R49 Per Month');
    await form.locator('#terms').check();
  } else {
    await form.locator('#phone').fill('0105550100');
    if (scenario.address) {
      await form.locator('#streetAddress').fill('10 Example Street');
      await form.locator('#suburb').fill('Hatfield');
      await form.locator('#city').fill('Pretoria');
      await form.locator('#province').click();
      await page.getByRole('option', { name: 'Gauteng', exact: true }).click();
      await form.locator('#postalCode').fill('0083');
    }
    await form.locator('#privacy').check();
  }
};

for (const scenario of scenarios) {
  test(`${scenario.label}: required fields block empty submissions`, { timeout: 45_000 }, async () => {
    const requests: { method: string; payload?: Record<string, unknown> }[] = [];
    const { page, form } = await openForm(scenario, 'success', requests);
    try {
      await form.getByRole('button', { name: scenario.submitButton, exact: true }).click();
      await page.getByText('Name is required.', { exact: true }).waitFor({ state: 'visible' });
      if (scenario.homepage) {
        await page.getByText('Please select an area code.', { exact: true }).waitFor({ state: 'visible' });
        await page.getByText('You must accept the terms and conditions.', { exact: true }).waitFor({ state: 'visible' });
      } else {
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
        await fillValidForm(page, form, scenario);
        await form.getByRole('button', { name: scenario.submitButton, exact: true }).click();
        await page.getByText(result === 'success' ? scenario.successText : scenario.errorText, { exact: true })
          .waitFor({ state: 'visible' });

        assert.equal(requests.length, 1, 'only the intercepted test request should be sent');
        assert.equal(requests[0].method, 'POST');
        assert.equal(requests[0].payload?.name, 'Browser Test User');
        assert.equal(requests[0].payload?.email, 'browser-test@example.invalid');
      } finally {
        await page.close();
      }
    });
  }
}
