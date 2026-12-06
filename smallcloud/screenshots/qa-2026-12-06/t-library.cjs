// SMA-94 desk Media library, driven like a user.
const { open, URL: BASE } = require('./pw.cjs');
const { execSync } = require('child_process');
const sql = (q) => execSync(`docker exec qa-postgres psql -U qa -d qa -At -c ${JSON.stringify(q)}`).toString().trim();
const settle = (p, ms = 2000) => p.waitForLoadState('load').then(() => p.waitForTimeout(ms));
const R = (ok, name, info = '') => console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? ' :: ' + info : ''}`);
const FIX = '/tmp/qa-desk-log/fixtures';
(async () => {
  const { page, shot, browser } = await open();
  await page.setViewportSize({ width: 1440, height: 900 });
  const summary = () => page.getByText(/files? · drop files anywhere|Nothing matches|No media yet/).first().innerText().catch(() => '?');
  const tiles = () => page.locator('[aria-label]').filter({ has: page.locator('img, video') }).evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  // classic order
  await page.goto(BASE + '/media'); await settle(page, 3000);
  const classicNames = (await page.locator('body').innerText()).match(/[\w-]+\.(png|jpe?g|webp|mp4)/g) || [];
  const classicFilters = await page.getByRole('group', { name: /Filter media/ }).count();
  await shot('40-classic-media');
  await page.goto(BASE + '/library'); await settle(page);
  await shot('41-library');
  const s0 = await summary(); const t0 = await tiles();
  console.log('LIB tiles:', t0.length, t0.join(','));
  console.log('CLASSIC names:', classicNames.length, classicNames.join(','));
  const dbCount = sql(`select count(*) from "Media" where "deletedAt" is null`);
  R(/^11 files/.test(s0) && t0.length === 11 && dbCount === '11', 'library lists all 11 files with count', `${s0} tiles=${t0.length} db=${dbCount}`);
  const named = t0.filter((n) => /^[a-z-]+\./.test(n));
  R(JSON.stringify(named) === JSON.stringify(classicNames.filter((n) => named.includes(n))), 'same uploaded files in the same order as classic /media', `classic=${classicNames.length} named=${named.length}`);
  R(classicFilters === 0, 'classic /media has no desk filters');
  // filters
  const want = { 'All': 11, 'Uploaded': 7, 'Generated': 4, 'Images': 9, 'Video': 2 };
  for (const [f, n] of Object.entries(want)) {
    await page.getByRole('group', { name: /Filter media/ }).getByRole('button', { name: new RegExp(f) }).or(page.getByRole('group', { name: /Filter media/ }).getByRole('radio', { name: new RegExp(f) })).first().click();
    await page.waitForTimeout(1500);
    const s = await summary(); const t = await tiles();
    R(s.startsWith(`${n} file`) && t.length === n, `filter ${f} -> ${n}`, `${s} tiles=${t.length} ${f === 'Video' ? t.join(',') : ''}`);
    await shot(`42-filter-${f.toLowerCase()}`);
  }
  // pressed state of filter + do filters combine?
  const pressed = await page.getByRole('group', { name: /Filter media/ }).locator('[aria-pressed=true], [aria-checked=true]').allInnerTexts();
  console.log('active filters now:', pressed);
  // search
  await page.getByRole('group', { name: /Filter media/ }).getByRole('button', { name: /All/ }).or(page.getByRole('group', { name: /Filter media/ }).getByRole('radio', { name: /All/ })).first().click();
  const search = page.getByRole('searchbox', { name: /Search media/ }).or(page.getByLabel('Search media')).first();
  await search.fill('desk'); await page.waitForTimeout(1500);
  R((await summary()).startsWith('1 file') && (await tiles()).join() === 'desk-notes.jpg', 'search "desk" -> desk-notes.jpg', await summary());
  await search.fill('deskzzz'); await page.waitForTimeout(1500);
  R(/Nothing matches/.test(await page.locator('body').innerText()), 'search with no match -> "Nothing matches"'); await shot('43-no-match');
  await search.fill('team'); await page.waitForTimeout(1200);
  await page.getByRole('group', { name: /Filter media/ }).getByRole('button', { name: /Video/ }).or(page.getByRole('group', { name: /Filter media/ }).getByRole('radio', { name: /Video/ })).first().click(); await page.waitForTimeout(1500);
  R((await tiles()).join() === 'team-call.mp4', 'search "team" + Video -> team-call.mp4 only', (await tiles()).join());
  await search.fill(''); await page.getByRole('group', { name: /Filter media/ }).getByRole('button', { name: /All/ }).or(page.getByRole('group', { name: /Filter media/ }).getByRole('radio', { name: /All/ })).first().click(); await page.waitForTimeout(1500);
  // preview a generated tile
  const gen = page.locator('[aria-label]').filter({ hasText: /Generated/ }).filter({ has: page.locator('img') }).first();
  await gen.click(); await page.waitForTimeout(1000);
  const panel = await page.locator('aside, [role=complementary], [aria-label="Media details"]').last().innerText().catch(() => '');
  console.log('PANEL:', panel.replace(/\n+/g, ' | ').slice(0, 300));
  R(/Generated/.test(panel) && /Alt text/i.test(panel) && /Download/.test(panel) && /Delete/.test(panel), 'preview panel shows source, alt text, Download, Delete');
  await shot('44-preview-generated');
  // ? sheet while preview open
  await page.mouse.click(700, 860); await page.keyboard.press('Shift+Slash'); await page.waitForTimeout(600);
  const sheet = await page.getByRole('dialog').innerText().catch(() => '');
  R(/Close the preview/.test(sheet), '? sheet lists "Close the preview" while a preview is open');
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  R((await page.getByRole('dialog').count()) === 0, 'Esc closes the ? sheet while a preview is open', 'dialogs=' + (await page.getByRole('dialog').count()));
  if (await page.getByRole('dialog').count()) await page.getByRole('dialog').getByRole('button').first().click();
  await page.keyboard.press('Control+k'); await page.waitForTimeout(500); await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  R((await page.getByRole('dialog').count()) === 0, 'Esc closes the Ctrl+K palette while a preview is open', 'dialogs=' + (await page.getByRole('dialog').count()));
  if (await page.getByRole('dialog').count()) { await shot('51-palette-stuck-with-preview'); await page.getByRole('dialog').getByRole('button').first().click().catch(() => {}); await page.mouse.click(5, 5); }
  // hover tooltip on Generated badge
  // Esc closes the preview
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  R((await page.getByRole('button', { name: /^Delete$/ }).count()) === 0, 'Esc closes the preview');
  // upload via Ctrl+U (file chooser)
  const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null), page.keyboard.press('Control+u')]);
  R(!!fc, 'Ctrl+U opens the file chooser');
  if (fc) { await fc.setFiles(`${FIX}/launch-hero.png`); await page.waitForTimeout(4000); }
  const toastsU = await page.locator('[role=status], [role=alert], [class*=toast], [data-sonner-toast]').allInnerTexts();
  R((await summary()).startsWith('12 files'), 'upload launch-hero.png -> 12 files', `${await summary()} toasts=${JSON.stringify(toastsU)}`);
  await shot('45-after-upload');
  const ui = await page.locator('body').innerText();
  R(/launch-hero\.png/.test(ui), 'uploaded file shows in grid / panel');
  // Upload button
  const [fc2] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null), page.getByRole('button', { name: /^Upload/ }).first().click()]);
  R(!!fc2, 'Upload button opens the file chooser'); if (fc2) await fc2.setFiles([]);
  // drag & drop a file
  const buf = require('fs').readFileSync(`${FIX}/gen-b.png`).toString('base64');
  const dt = await page.evaluateHandle(async (b64) => { const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); const d = new DataTransfer(); d.items.add(new File([bin], 'dropped-sketch.png', { type: 'image/png' })); return d; }, buf);
  await page.evaluate(() => { const el = document.elementFromPoint(800, 600); el.setAttribute('data-qa-drop', '1'); }); const zone = page.locator('[data-qa-drop]');
  await zone.dispatchEvent('dragenter', { dataTransfer: dt }); await page.waitForTimeout(300); await shot('46-drag-over');
  await zone.dispatchEvent('dragover', { dataTransfer: dt }); await zone.dispatchEvent('drop', { dataTransfer: dt }); await page.waitForTimeout(4000);
  R((await summary()).startsWith('13 files'), 'drop a file anywhere uploads it -> 13', await summary());
  // alt text on launch-hero
  if (!(await page.getByRole('button', { name: /^Delete$/ }).count()) || !/launch-hero/.test(await page.locator('body').innerText())) { await page.getByRole('button', { name: 'launch-hero.png' }).first().click(); await page.waitForTimeout(800); }
  if (!(await page.getByRole('button', { name: /^Delete$/ }).count())) { await page.getByRole('button', { name: 'launch-hero.png' }).first().click(); await page.waitForTimeout(800); }
  console.log('panel now:', (await page.locator('body').innerText()).match(/launch-hero[^\n]*/g));
  const alt = page.getByPlaceholder('Describe the image for screen readers');
  await alt.fill('A warm yellow to red gradient'); await alt.press('Tab'); await page.waitForTimeout(1500);
  const altDb = sql(`select coalesce(alt,'') from "Media" where "originalName"='launch-hero.png' and "deletedAt" is null`);
  R(altDb === 'A warm yellow to red gradient', 'alt text saved on blur', `db="${altDb}"`);
  // download
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }).catch(() => null), page.getByRole('link', { name: /Download/ }).or(page.getByRole('button', { name: /Download/ })).first().click()]);
  const newTab = page.context().pages().length > 1 ? page.context().pages().at(-1) : null;
  R(!!dl || !!newTab, 'Download gives the file', dl ? dl.suggestedFilename() : newTab ? 'opened ' + newTab.url() : 'nothing');
  if (newTab && newTab !== page) await newTab.close();
  // delete: cancel then confirm
  await page.getByRole('button', { name: /^Delete$/ }).first().click(); await page.waitForTimeout(600);
  const ad = page.getByRole('alertdialog'); R(await ad.isVisible(), 'Delete asks first', (await ad.innerText()).replace(/\n+/g, ' / '));
  await shot('47-delete-confirm');
  // shortcuts behind the confirm?
  await page.keyboard.press('n'); await page.waitForTimeout(1200);
  R(new globalThis.URL(page.url()).pathname === '/library', 'pressing n with the delete confirm open does not navigate', page.url());
  if (new globalThis.URL(page.url()).pathname !== '/library') { await page.goto(BASE + '/library'); await settle(page); await page.getByRole('button', { name: 'launch-hero.png' }).first().click(); await page.waitForTimeout(800); await page.getByRole('button', { name: /^Delete$/ }).first().click(); await page.waitForTimeout(600); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  R(!(await page.getByRole('alertdialog').isVisible().catch(() => false)) && (await summary()).startsWith('13'), 'Esc cancels delete, file kept');
  await page.getByRole('button', { name: /^Delete$/ }).first().click(); await page.waitForTimeout(500);
  await page.getByRole('alertdialog').getByRole('button', { name: /Delete file/ }).click(); await page.waitForTimeout(2500);
  const delDb = sql(`select count(*) from "Media" where "originalName"='launch-hero.png' and "deletedAt" is null`);
  R((await summary()).startsWith('12 files') && delDb === '0', 'Delete file removes it (12, soft-deleted in DB)', await summary());
  await shot('48-after-delete');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
