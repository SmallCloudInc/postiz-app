// Read-only smoke check of the live instance on :4007 (https://forge.tail87a29.ts.net:4007, tailscale serve; the bare IP over http is a 400 from the TLS listener).
// Fresh browser, no cookies; loads the login page and its static assets only.
// No typing, no clicks, no sign-in.
const { chromium } = require('/home/viperfx/.cache/qa-desk-tools/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/home/viperfx/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome' });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' }); const page = await ctx.newPage();
  const errs = [], fails = [], assets = { ok: 0, bad: [] };
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 200)));
  page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 200)));
  page.on('requestfailed', (r) => fails.push(`${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => { const u = r.url(); if (/\.(js|css|woff2?|png|svg|ico)(\?|$)/.test(u)) { r.status() < 400 ? assets.ok++ : assets.bad.push(`${r.status()} ${u}`); } });
  const base = process.argv[2];
  const res = await page.goto(base + '/auth/login', { waitUntil: 'load' }); await page.waitForTimeout(4000);
  console.log('status', res.status(), 'final url', page.url().replace(base, '<live>'));
  console.log('version text:', (await page.locator('body').innerText()).match(/v2\.26\.0-smallcloud\.\d+/)?.[0] || '(not shown on login)');
  console.log('has email+password inputs:', await page.locator('input[name=email]').count(), await page.locator('input[name=password]').count());
  console.log('static assets ok:', assets.ok, 'bad:', JSON.stringify(assets.bad));
  console.log('console errors:', JSON.stringify(errs)); console.log('failed requests:', JSON.stringify(fails.map((f) => f.replace(base, '<live>'))));
  await page.screenshot({ path: __dirname + '/70-live-login-smoke.png' });
  await b.close();
})();
