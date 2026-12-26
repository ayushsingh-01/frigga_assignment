import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { once } from 'node:events';
import { chromium } from 'playwright';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../server/app.js';
import { User } from '../server/models.js';

const mongo = await MongoMemoryServer.create();
let server;
let browser;
try {
  await mongoose.connect(mongo.getUri());
  await User.init();
  server = createApp({ secret: 'browser-test-secret-with-at-least-32-characters' }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1020 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url);
  await page.getByRole('button', { name: /new to incidenthub/i }).click();
  await page.getByLabel('Name', { exact: true }).fill('Alex Morgan');
  await page.getByLabel('Email', { exact: true }).fill('alex@example.test');
  await page.getByLabel('Password', { exact: true }).fill('browser-test-password');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await page.getByRole('heading', { name: 'Overview', exact: true }).waitFor();

  async function report(title, description, severity, category) {
    await page.getByRole('button', { name: 'Report incident', exact: true }).click();
    const form = page.getByRole('dialog');
    await form.getByLabel('Title').fill(title);
    await form.getByLabel('Description').fill(description);
    await form.getByLabel('Severity').selectOption(severity);
    await form.getByLabel('Category').selectOption(category);
    await form.getByRole('button', { name: 'Report incident', exact: true }).click();
    await form.getByRole('heading', { name: title }).waitFor();
    return form;
  }

  const first = 'Checkout API returning 503';
  let detail = await report(first, 'Checkout requests fail after the latest deployment.', 'Critical', 'API');
  await detail.getByRole('button', { name: 'Edit incident' }).click();
  await detail.getByLabel('Status').selectOption('Investigating');
  await detail.getByRole('button', { name: 'Save changes' }).click();
  await detail.getByText('Open → Investigating', { exact: true }).waitFor();
  await detail.getByLabel('Progress note').fill('Error rates rose immediately after the rollout.');
  await detail.getByRole('button', { name: 'Add note' }).click();
  await detail.locator('.timeline').getByText('Error rates rose immediately after the rollout.', { exact: true }).waitFor();
  await detail.getByRole('button', { name: 'Close dialog' }).click();

  detail = await report('Replica lag on reporting database', 'Reporting reads are delayed during the nightly import.', 'High', 'Database');
  await detail.getByRole('button', { name: 'Edit incident' }).click();
  await detail.getByLabel('Status').selectOption('Resolved');
  await detail.getByLabel('Resolution notes').fill('Throttled the import and verified replica lag recovered.');
  await detail.getByRole('button', { name: 'Save changes' }).click();
  await detail.getByText('Throttled the import and verified replica lag recovered.', { exact: true }).waitFor();
  await detail.getByRole('button', { name: 'Close dialog' }).click();

  detail = await report('Background worker queue delay', 'Thumbnail processing is taking longer than usual.', 'Medium', 'Infrastructure');
  await detail.getByRole('button', { name: 'Close dialog' }).click();
  detail = await report('Staging deploy notification missing', 'The deployment completed without posting its summary.', 'Low', 'Deployment');
  await detail.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('button', { name: 'Staging deploy notification missing' }).waitFor();
  await page.locator('.metric.total strong').getByText('4', { exact: true }).waitFor();

  if (process.argv.includes('--screenshots')) {
    await mkdir('screenshots', { recursive: true });
    await page.screenshot({ path: 'screenshots/dashboard.png', fullPage: true, animations: 'disabled' });
    await page.getByRole('button', { name: first }).click();
    await page.getByRole('dialog').locator('.timeline').getByText('Error rates rose immediately after the rollout.', { exact: true }).waitFor();
    await page.screenshot({ path: 'screenshots/timeline.png', fullPage: true, animations: 'disabled' });
    await page.getByRole('button', { name: 'Close dialog' }).click();
  }

  await page.getByRole('button', { name: 'Incidents', exact: true }).click();
  await page.getByLabel('Search').fill('checkout');
  await page.getByLabel('Severity').selectOption('Critical');
  await page.getByLabel('Status').selectOption('Investigating');
  await page.getByLabel('Category').selectOption('API');
  await page.getByText('1 incident', { exact: true }).waitFor();
  await page.getByRole('button', { name: first }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Delete incident', exact: true }).click();
  await page.getByText('No incidents match this view.').waitFor();

  await page.reload();
  await page.getByRole('heading', { name: 'Overview', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel('Email', { exact: true }).fill('alex@example.test');
  await page.getByLabel('Password', { exact: true }).fill('browser-test-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Analytics', exact: true }).click();
  await page.locator('.metric.total strong').getByText('3', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  if (process.argv.includes('--screenshots')) {
    await page.screenshot({ path: 'screenshots/mobile.png', fullPage: true, animations: 'disabled' });
  }
  await page.getByRole('button', { name: 'Incidents', exact: true }).click();
  await page.getByText('3 incidents', { exact: true }).waitFor();
  const results = page.getByRole('region', { name: 'Incident results' });
  await results.focus();
  assert.equal(await results.evaluate(element => element === document.activeElement && element.scrollWidth > element.clientWidth), true);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
  console.log('Browser workflow passed on desktop and mobile.');
} finally {
  await browser?.close();
  if (server) await new Promise(resolve => server.close(resolve));
  await mongoose.disconnect();
  await mongo.stop();
}
