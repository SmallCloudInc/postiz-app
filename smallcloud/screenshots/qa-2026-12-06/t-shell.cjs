// SMA-76 desk shell, driven like a user. Prints PASS/FAIL lines.
const { open, URL: BASE } = require('./pw.cjs'); const URL = Object.assign(globalThis.URL, {}); 
const { chromium } = require('/home/viperfx/.cache/qa-desk-tools/node_modules/playwright');
const settle = (p, ms = 1500) => p.waitForLoadState('load').then(() => p.waitForTimeout(ms));
const R = (ok, name, info = '') => console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? ' :: ' + info : ''}`);
(async () => {
  const { page, shot, browser } = await open();
  await page.setViewportSize({ width: 1440, height: 900 });
  // rail nav by click
  const pages = [['Write', '/write'], ['Queue', '/queue'], ['Research', '/research'], ['Replies', '/replies'], ['Weekly', '/weekly'], ['Media', '/library'], ['Insights', '/insights'], ['Settings', '/write/settings']];
  await page.goto(BASE + '/write'); await settle(page);
  for (const [label, href] of pages) {
    await page.locator('nav a, aside a').filter({ hasText: new RegExp(`^${label}$`) }).first().click();
    await page.waitForURL('**' + href); await settle(page, 1200);
    const cur = await page.locator('a[aria-current=page]').allInnerTexts();
    R(new URL(page.url()).pathname === href && cur.map(s=>s.trim()).filter(Boolean).join() === label, `rail click ${label}`, `${page.url()} current=${JSON.stringify(cur)}`);
    await shot(`03-page-${label.toLowerCase()}`);
  }
  // g-chords from the body
  for (const [k, href] of [['w', '/write'], ['q', '/queue'], ['r', '/research'], ['p', '/replies'], ['k', '/weekly'], ['m', '/library'], ['i', '/insights']]) {
    await page.mouse.click(900, 600);
    await page.keyboard.press('g'); await page.keyboard.press(k); await page.waitForTimeout(1500);
    R(new URL(page.url()).pathname === href, `g ${k} -> ${href}`, page.url());
  }
  await page.goto(BASE + '/write'); await settle(page);
  // [ collapses the rail
  const railW = async () => page.evaluate(() => { const a = document.querySelector('aside, nav'); return a ? Math.round(a.getBoundingClientRect().width) : -1; });
  const w0 = await railW(); await page.keyboard.press('BracketLeft'); await page.waitForTimeout(600); const w1 = await railW();
  R(w1 < w0, '[ collapses the rail', `${w0} -> ${w1}`); await shot('04-rail-collapsed');
  await page.keyboard.press('BracketLeft'); await page.waitForTimeout(600); R(await railW() === w0, '[ expands the rail again');
  // focus mode
  await page.keyboard.press('Control+Period'); await page.waitForTimeout(600);
  const railInFocus = await page.locator('a[href="/queue"]').count();
  R(railInFocus === 0, 'Ctrl+. focus mode hides the rail', `rail links=${railInFocus}`); await shot('05-focus-mode');
  await page.keyboard.press('Control+Period'); await page.waitForTimeout(600);
  R(await page.locator('a[href="/queue"]').count() > 0, 'Ctrl+. leaves focus mode');
  // palette
  await page.keyboard.press('Control+k'); await page.waitForTimeout(600);
  const dlg = page.getByRole('dialog');
  R(await dlg.isVisible(), 'Ctrl+K opens the palette'); await shot('06-palette');
  await page.keyboard.type('media'); await page.waitForTimeout(400); await shot('06b-palette-media');
  R(new URL(page.url()).pathname === '/write', 'typing "m" in the palette does not trigger g m / shortcuts');
  await page.keyboard.press('Enter'); await page.waitForTimeout(1800);
  R(new URL(page.url()).pathname === '/library', 'palette "media" + Enter -> /library', page.url());
  await page.keyboard.press('Control+k'); await page.waitForTimeout(500); await page.keyboard.type('sett'); await page.waitForTimeout(400);
  const opts = (await page.getByRole('dialog').innerText()).replace(/\n+/g, ' | ');
  R(/Settings/.test(opts), 'palette "sett" lists Settings', opts.slice(0, 200));
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  R(!(await page.getByRole('dialog').isVisible().catch(() => false)), 'Esc closes the palette');
  // ? sheet
  await page.goto(BASE + '/library'); await settle(page);
  await page.mouse.click(1300, 860);
  await page.keyboard.press('Shift+Slash'); await page.waitForTimeout(700);
  const sheet = await page.getByRole('dialog').innerText().catch(() => '');
  console.log('SHEET:', sheet.replace(/\n+/g, ' | '));
  const want = ['Command palette', 'Keyboard shortcuts', 'Collapse or expand the rail', 'Show or hide the side panel', 'Focus mode', 'New draft', 'Go to Write', 'Go to Media', 'Upload media', 'Close the preview'];
  const missing = want.filter((w) => !sheet.includes(w));
  R(missing.length === 0, '? sheet lists every registered shortcut (incl. page ones on /library)', 'missing=' + missing.join(','));
  await shot('07-shortcuts-sheet'); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  // typing never fires shortcuts
  const search = page.getByRole('searchbox').or(page.locator('input[type=search], input[placeholder*="Search" i]')).first();
  await search.click(); await page.keyboard.type('g m [ ? n'); await page.waitForTimeout(800);
  const dialogs = await page.getByRole('dialog').count();
  R(new URL(page.url()).pathname === '/library' && await railW() === w0 && dialogs === 0, 'typing "g m [ ? n" in Media search fires nothing', `url=${page.url()} rail=${await railW()} dialogs=${dialogs}`);
  await search.fill('');
  // n = new draft
  await page.mouse.click(1300, 860); await page.keyboard.press('n'); await page.waitForTimeout(1500);
  R(new URL(page.url()).pathname === '/write', 'n -> new draft (Write)', page.url());
  // signed-out
  const b2 = await chromium.launch({ executablePath: '/home/viperfx/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome' });
  const p2 = await b2.newPage(); await p2.goto(BASE + '/library'); await p2.waitForTimeout(2500);
  R(new URL(p2.url()).pathname.startsWith('/auth'), 'signed-out /library -> /auth', p2.url()); await b2.close();
  // desk-kit is dev only
  const r = await page.goto(BASE + '/desk-kit'); await settle(page);
  R(r.status() === 404, '/desk-kit is 404 in the production build', 'status ' + r.status());
  // CSS leak: desk rules scoped under .desk; classic body has no .desk
  await page.goto(BASE + '/launches'); await settle(page, 3000);
  const leak = await page.evaluate(() => { const out = []; for (const s of document.styleSheets) { let rules; try { rules = s.cssRules; } catch { continue; } for (const r of rules) { const t = r.cssText; if (/--desk-|\bdesk-/.test(t) && r.selectorText && !r.selectorText.split(',').every((x) => /\.desk\b|\.(hover\\:|focus\\:|group-hover\\:|md\\:|placeholder\\:|disabled\\:|focus-visible\\:)?[a-z-]*desk-/.test(x))) out.push(r.selectorText); } } return { body: document.body.className, deskEl: !!document.querySelector('.desk'), out: out.slice(0, 15) }; });
  R(!leak.deskEl && leak.out.length === 0, 'classic /launches: no .desk root and no unscoped desk rule', JSON.stringify(leak));
  await shot('08-classic-launches');
  // mobile
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto(BASE + '/library'); await settle(page);
  await shot('09-mobile-library');
  await page.setViewportSize({ width: 1440, height: 900 });
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
