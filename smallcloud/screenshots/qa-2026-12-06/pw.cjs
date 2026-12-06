// Shared Playwright helper: connects to the QA Chrome over CDP (:9906), keeps
// one page, logs console errors, page errors and failed requests to
// /tmp/qa-desk-log/browser-errors.log, and saves screenshots next to this file.
const { chromium } = require('/home/viperfx/.cache/qa-desk-tools/node_modules/playwright');
const fs = require('fs'); const path = require('path');
const DIR = __dirname; const LOG = '/tmp/qa-desk-log/browser-errors.log';
exports.URL = 'http://localhost:4906';
exports.open = async () => {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9906');
  const ctx = browser.contexts()[0];
  const page = ctx.pages()[0] || (await ctx.newPage());
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  const note = (k, m) => fs.appendFileSync(LOG, `${new Date().toISOString()} ${k} ${page.url()} :: ${m}\n`);
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && note('console.' + m.type(), m.text().slice(0, 400)));
  page.on('pageerror', (e) => note('pageerror', e.message.slice(0, 400)));
  page.on('requestfailed', (r) => note('requestfailed', `${r.method()} ${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => r.status() >= 400 && note('http' + r.status(), `${r.request().method()} ${r.url()}`));
  const shot = async (name, opts = {}) => { await page.waitForTimeout(400); await page.screenshot({ path: path.join(DIR, name + '.png'), ...opts }); console.log('shot', name); };
  return { browser, ctx, page, shot };
};
