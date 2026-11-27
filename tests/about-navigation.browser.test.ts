import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';

test('About works through navigation, refresh, and return navigation', { timeout: 60_000 }, async () => {
  const baseUrl = (process.env.SSR_TEST_BASE_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/repl/tools/bin/chromium',
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  try {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    const assertAbout = async () => {
      await page.waitForURL('**/about');
      await page.getByRole('heading', { level: 1 }).filter({ hasText: 'South African Business' }).waitFor();
    };
    await page.getByRole('banner').getByRole('button', { name: 'About', exact: true }).click();
    await assertAbout();
    await page.reload({ waitUntil: 'networkidle' });
    await assertAbout();
    await page.getByRole('banner').getByRole('button', { name: 'Home', exact: true }).click();
    await page.waitForURL(baseUrl + '/');
    await page.getByRole('banner').getByRole('button', { name: 'About', exact: true }).click();
    await assertAbout();
    assert.deepEqual(errors, [], 'No browser errors should occur while using About');
  } finally {
    await browser.close();
  }
});
