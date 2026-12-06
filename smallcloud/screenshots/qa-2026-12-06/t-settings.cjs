// SMA-81 desk Settings and Channels, driven like a user. X's OAuth is the
// local stand-in (fake-x.cjs + mock-x-authorize.cjs); nothing reaches X.
const { open, URL: BASE } = require('./pw.cjs');
const { execSync } = require('child_process');
const sql = (q) => execSync(`docker exec qa-postgres psql -U qa -d qa -At -c ${JSON.stringify(q)}`).toString().trim();
const settle = (p, ms = 2000) => p.waitForLoadState('load').then(() => p.waitForTimeout(ms));
const R = (ok, name, info = '') => console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? ' :: ' + info : ''}`);
const path = (p) => new globalThis.URL(p.url()).pathname;
(async () => {
  const { page, shot, browser } = await open();
  await page.setViewportSize({ width: 1440, height: 900 });
  if (!process.env.ONLY_LINKS) {
  await page.goto(BASE + '/write/settings'); await settle(page);
  await shot('20-settings'); await shot('20b-settings-full', { fullPage: true });
  const txt = await page.locator('main').first().innerText().catch(() => page.locator('body').innerText());
  console.log('SETTINGS:', txt.replace(/\n+/g, ' | '));
  const row = (name) => page.locator('li, [role=listitem], div').filter({ hasText: name }).filter({ has: page.locator('button, a') }).last();
  for (const [n, s] of [['QA Viper', 'Disconnected'], ['QA Hirecrew', 'Connected'], ['QA Old', 'Disabled'], ['QA LinkedIn', 'Setup not finished']]) {
    const t = await row(n).innerText().catch(() => '');
    R(t.includes(s), `channel ${n} shows ${s}`, t.replace(/\n+/g, ' / '));
  }
  const before = sql(`select id||','||"refreshNeeded"||','||token from "Integration" where id='qa-x-viper'`);
  // Reconnect @viper_fx
  await page.getByRole('button', { name: /Reconnect QA Viper/i }).or(row('QA Viper').getByText('Reconnect')).first().click();
  await page.waitForURL('http://localhost:4396/**', { timeout: 20000 }); await settle(page, 500);
  await shot('21-mock-x-consent');
  R(true, 'Reconnect goes to X consent page (stand-in)', page.url().slice(0, 120));
  await page.click('#authorize');
  await page.waitForURL('**/write/settings**', { timeout: 30000 }); await settle(page, 1500);
  await shot('22-back-on-settings-after-reconnect');
  const toast = await page.locator('[role=status], [role=alert], [data-sonner-toast], .toaster, [class*=toast]').allInnerTexts();
  R(path(page) === '/write/settings', 'callback returns to /write/settings', page.url() + ' toast=' + JSON.stringify(toast));
  await page.waitForTimeout(1500);
  const after = sql(`select id||','||"refreshNeeded"||','||token from "Integration" where id='qa-x-viper'`);
  const n = sql(`select count(*) from "Integration" where "deletedAt" is null`);
  R(after.startsWith('qa-x-viper,false,') && after !== before && n === '4', 'same Integration row reconnected (refreshNeeded=false, new token, no new row)', `${before.replace(/,[^,]*$/, ',<tok>')} -> ${after.replace(/,[^,]*$/, ',<new tok>')} rows=${n}`);
  const vt = await row('QA Viper').innerText().catch(() => '');
  R(vt.includes('Connected') && !vt.includes('Disconnected'), 'QA Viper now shows Connected', vt.replace(/\n+/g, ' / '));
  await shot('23-settings-after-reconnect');
  // Setup-not-finished channel action
  const li = row('QA LinkedIn'); const liLinks = await li.locator('a').evaluateAll((as) => as.map((a) => a.getAttribute('href') + ' ' + a.innerText));
  console.log('LinkedIn row actions:', liLinks);
  // Connect a channel dialog
  await page.getByRole('button', { name: /Connect a channel/i }).first().click(); await page.waitForTimeout(800);
  const dlg = page.getByRole('dialog'); R(await dlg.isVisible(), 'Connect a channel opens a dialog');
  const items = await dlg.locator('button, a').allInnerTexts(); console.log('CONNECT DIALOG items:', items.length, items.join(' | ').slice(0, 400));
  await shot('24-connect-dialog');
  await dlg.locator('input').first().click(); await page.keyboard.type('lin'); await page.waitForTimeout(500); await shot('25-connect-search');
  const filtered = await dlg.locator('button, a').allInnerTexts(); console.log('after "lin":', filtered.join(' | '));
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  // Connect X as a new channel: stop at the consent page
  await page.getByRole('button', { name: /Connect a channel/i }).first().click(); await page.waitForTimeout(600);
  await page.getByRole('dialog').locator('input').first().fill(''); await page.getByRole('dialog').locator('input').first().click(); await page.keyboard.type('X'); await page.waitForTimeout(400);
  await page.getByRole('dialog').getByRole('button', { name: 'X', exact: true }).click();
  await page.waitForURL('http://localhost:4396/**', { timeout: 20000 }).then(() => R(true, 'Connect X goes to X consent (new connection)', page.url().slice(0, 100))).catch(() => R(false, 'Connect X goes to X consent', page.url()));
  await page.goBack(); await settle(page);
  // Theme + shortcuts
  const theme = await page.getByText('Theme').locator('xpath=ancestor::*[2]').innerText().catch(() => '');
  console.log('THEME row:', theme.replace(/\n+/g, ' / '));
  await page.getByRole('button', { name: /Show all/i }).click(); await page.waitForTimeout(600);
  R(/Keyboard shortcuts/.test(await page.getByRole('dialog').innerText().catch(() => '')), 'Show all opens the ? sheet');
  await page.keyboard.press('Escape');
  }
  // Classic links
  const links = [['Settings', '/settings'], ['Media', '/media'], ['Analytics', '/analytics'], ['Review history', '/review'], ['Articles', '/launches']];
  for (const [label, href] of links) {
    await page.goto(BASE + '/write/settings'); await settle(page, 1200);
    const a = page.getByRole('link', { name: `Open ${label} in Classic Postiz` }); console.log('link html:', (await a.evaluate((x) => x.outerHTML.slice(0, 160))));
    const target = await a.getAttribute('target');
    const [popup] = await Promise.all([target === '_blank' ? page.context().waitForEvent('page') : Promise.resolve(null), a.click()]);
    const p = popup || page; await settle(p, 3500);
    const ok = path(p) === href; const body = (await p.locator('body').innerText()).slice(0, 120).replace(/\n+/g, ' / ');
    R(ok && !/could not be found|404/.test(body), `classic link ${label} -> ${href}`, `${p.url()} target=${target} :: ${body}`);
    await p.screenshot({ path: `${__dirname}/26-classic-${label.toLowerCase().replace(/ /g, '-')}.png` });
    if (label === 'Articles') {
      const create = p.getByText('Create Post').first(); await create.click(); await p.waitForTimeout(2500);
      await p.screenshot({ path: `${__dirname}/27-classic-editor-from-articles.png` });
      console.log('editor text:', (await p.locator('body').innerText()).match(/Article[^\n]*/g)?.slice(0, 5));
      await p.keyboard.press('Escape');
    }
    if (popup) await popup.close();
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
