import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright-core';
import { locationEntries } from '../locationDirectoryData';

const baseUrl = (process.env.SSR_TEST_BASE_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');
const appOrigin = new URL(baseUrl).origin;
let browser: Browser;

before(async () => {
  const response = await fetch(baseUrl).catch((error: unknown) => {
    throw new Error(`Cannot reach ${baseUrl}; start the application before running landline location tests.`, { cause: error });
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

test('landline locations directory searches aliases and filters all provinces', { timeout: 45_000 }, async () => {
  const page = await browser.newPage();
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === appOrigin || url.protocol === 'data:' || url.protocol === 'blob:') {
      await route.continue();
    } else {
      await route.abort();
    }
  });

  try {
    await page.goto(`${baseUrl}/services/landline-numbers/locations`, { waitUntil: 'load', timeout: 30_000 });
    const directory = page.locator('section[aria-labelledby="all-places-heading"]');
    const placeRows = directory.locator('li[id^="place-"]');
    const provinceSelect = page.locator('#landline-province-filter');
    assert.equal(await placeRows.count(), locationEntries.length);
    assert.equal(await provinceSelect.locator('option').count(), 10);

    await page.getByLabel('Search a city, town, or alternate name').fill('Port Elizabeth');
    await page.getByText('1 place found', { exact: true }).waitFor();
    assert.equal(await placeRows.count(), 1);
    assert.match(await placeRows.first().innerText(), /Gqeberha[\s\S]*Port Elizabeth/);
    assert.equal(await placeRows.first().getByRole('link', { name: 'Open landline number guide for Gqeberha' }).count(), 1);

    await page.getByRole('button', { name: 'Clear filters' }).click();
    await provinceSelect.selectOption({ label: 'Western Cape' });
    await page.getByRole('heading', { name: 'Western Cape', exact: true }).waitFor();
    assert.equal(await directory.locator('section[aria-labelledby^="landline-province-"]').count(), 1);
    assert.ok(await placeRows.count() > 0);
  } finally {
    await page.close();
  }
});
