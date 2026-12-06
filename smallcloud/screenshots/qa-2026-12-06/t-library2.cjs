// SMA-94 part 2: total count across pages, paging, tooltip, empty / loading /
// error states, phone layout, classic /media unchanged. 42 files (8 uploaded,
// 34 generated) at this point.
const { open, URL: BASE } = require('./pw.cjs');
const { execSync } = require('child_process');
const sql = (q) => execSync(`docker exec qa-postgres psql -U qa -d qa -At -c ${JSON.stringify(q)}`).toString().trim();
const settle = (p, ms = 2000) => p.waitForLoadState('load').then(() => p.waitForTimeout(ms));
const R = (ok, name, info = '') => console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? ' :: ' + info : ''}`);
(async () => {
  const { page, shot, browser } = await open();
  await page.setViewportSize({ width: 1440, height: 900 });
  const summary = () => page.getByText(/files? · drop files anywhere|Nothing matches|No media yet/).first().innerText().catch(() => '?');
  const tileCount = () => page.getByRole('button').evaluateAll((b) => b.filter((x) => /\.(png|jpe?g|webp|mp4)$/.test(x.getAttribute('aria-label') || '')).length);
  const filt = (n) => page.getByRole('group', { name: /Filter media/ }).getByRole('button', { name: new RegExp(n) }).first();
  await page.goto(BASE + '/library'); await settle(page);
  const total = sql(`select count(*) from "Media" where "deletedAt" is null`);
  R((await summary()).startsWith(`${total} files`), `total count shows all ${total} files, not the page size`, `${await summary()} tiles on page=${await tileCount()}`);
  const pager = page.getByRole('navigation', { name: /Media pages/ });
  console.log('pager:', (await pager.innerText().catch(() => 'none')).replace(/\n+/g, ' '));
  await shot('52-library-page1'); await shot('52b-library-page1-full', { fullPage: true });
  await pager.getByRole('button', { name: /Next/ }).click(); await page.waitForTimeout(1500);
  R((await pager.innerText()).includes('2 of 3') && (await tileCount()) === 18, 'Next -> page 2 of 3 with 18 tiles', `${(await pager.innerText()).replace(/\n+/g, ' ')} tiles=${await tileCount()}`);
  await pager.getByRole('button', { name: /Next/ }).click(); await page.waitForTimeout(1500);
  R((await tileCount()) === 6, 'page 3 has the last 6', `tiles=${await tileCount()}`);
  await shot('53-library-page3');
  // filter while on page 3
  await filt('Uploaded').click(); await page.waitForTimeout(1500);
  R((await summary()).startsWith('8 files') && (await tileCount()) === 8, 'switching filter on page 3 resets to page 1 (Uploaded 8)', `${await summary()} tiles=${await tileCount()} pager=${(await pager.innerText().catch(() => 'none')).replace(/\n+/g, ' ')}`);
  await filt('Generated').click(); await page.waitForTimeout(1500);
  R((await summary()).startsWith('34 files'), 'Generated total 34 across pages', await summary());
  await filt('All').click(); await page.waitForTimeout(1200);
  // tooltip
  const tip = await page.locator('span[title]').filter({ hasText: 'Generated' }).first().getAttribute('title');
  R(tip === 'Made or added by an agent', 'Generated badge tooltip (native title)', tip);
  await shot('54-generated-tooltip');
  if (process.env.SKIP_STATES) { await page.goto(BASE + '/library'); } else {
  // loading state
  await page.route('**/api/media?*', async (r) => { await new Promise((x) => setTimeout(x, 4000)); await r.continue(); });
  await page.goto(BASE + '/library'); await page.waitForTimeout(1200); await shot('55-loading');
  console.log('LOADING text:', (await page.locator('body').innerText()).slice(0, 200).replace(/\n+/g, ' | '));
  await page.waitForTimeout(4000); await page.unroute('**/api/media?*');
  // error state
  await page.route('**/api/media?*', (r) => r.fulfill({ status: 500, body: '{"message":"boom"}', contentType: 'application/json' }));
  await page.goto(BASE + '/library'); await page.waitForTimeout(3000); await shot('56-error');
  const errText = (await page.locator('body').innerText()).replace(/\n+/g, ' | ');
  console.log('ERROR text:', errText.slice(0, 300));
  R(!/No media yet/.test(errText) && /(couldn|error|try again|went wrong)/i.test(errText), 'API error shows an error state (not "No media yet")', errText.match(/Media \|.*?\|.*?\|.*?\|/)?.[0]);
  await page.unroute('**/api/media?*');
  // empty state
  sql(`update "Media" set "deletedAt"='2000-01-01' where "deletedAt" is null`);
  await page.goto(BASE + '/library'); await settle(page); await shot('57-empty');
  R(/No media yet/.test(await page.locator('body').innerText()), 'empty library shows "No media yet"', (await page.locator('body').innerText()).match(/No media yet[^]*?Upload/)?.[0]?.replace(/\n+/g, ' | '));
  sql(`update "Media" set "deletedAt"=null where "deletedAt"='2000-01-01'`);
  }
  // phone
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto(BASE + '/library'); await settle(page);
  await shot('58-phone-library');
  await page.getByRole('button').filter({ has: page.locator('img, video') }).first().click(); await page.waitForTimeout(800);
  R(await page.getByRole('dialog').isVisible(), 'phone: tapping a file opens the details dialog'); await shot('59-phone-details');
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  const rail = page.getByRole('button', { name: /menu|Open the rail|navigation/i }).first();
  console.log('phone buttons:', (await page.getByRole('button').evaluateAll((b) => b.slice(0, 6).map((x) => x.getAttribute('aria-label') || x.innerText))).join(' | '));
  await page.setViewportSize({ width: 1440, height: 900 });
  // classic media page 1 vs desk page 1 order
  await page.goto(BASE + '/media'); await settle(page, 3000); await shot('60-classic-media-42');
  const classicBody = await page.locator('body').innerText();
  console.log('classic pager/filters:', classicBody.match(/(Uploaded|Generated|Images|Video|Previous|Next|of \d+)/g));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
