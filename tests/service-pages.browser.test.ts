import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright-core';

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

const openPage = async (pathname: string) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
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

test('unselected PBX platform page remains available through its lazy client route', { timeout: 45_000 }, async () => {
  const page = await openPage('/services/hosted-pbx/vodia');
  try {
    await page.getByRole('heading', { level: 1, name: 'Cloud Voice, Built for Business.', exact: true })
      .waitFor({ state: 'visible' });
    await page.getByRole('banner').waitFor({ state: 'visible' });
  } finally {
    await page.close();
  }
});
