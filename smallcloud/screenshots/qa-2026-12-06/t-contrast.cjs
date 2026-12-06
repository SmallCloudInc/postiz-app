// WCAG AA audit of rendered text on the desk pages (light). For each visible
// text node: its colour vs the first opaque background up the tree.
const { open, URL: BASE } = require('./pw.cjs');
const audit = () => { const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const [r, g, b] = m.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const alpha = (c) => { const m = c.match(/[\d.]+/g); return m.length > 3 ? +m[3] : 1; };
  const bgOf = (el) => { while (el) { const b = getComputedStyle(el).backgroundColor; if (alpha(b) > 0.5) return b; el = el.parentElement; } return 'rgb(255,255,255)'; };
  const out = []; const w = document.createTreeWalker(document.querySelector('.desk') || document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const n = w.currentNode; if (!n.textContent.trim()) continue; const el = n.parentElement; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); if (!r.width || cs.visibility === 'hidden' || +cs.opacity === 0) continue; if (el.closest('[disabled],[aria-disabled=true]')) continue;
    const fg = cs.color, bg = bgOf(el); const a = lum(fg), b = lum(bg); const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); const size = parseFloat(cs.fontSize), wt = +cs.fontWeight; const large = size >= 24 || (size >= 18.66 && wt >= 700);
    if (ratio < (large ? 3 : 4.5)) out.push(`${ratio.toFixed(2)} "${n.textContent.trim().slice(0, 40)}" ${fg} on ${bg} ${size}px/${wt}`); }
  return [...new Set(out)]; };
(async () => { const { page, browser } = await open(); await page.setViewportSize({ width: 1440, height: 900 });
  const check = async (label, prep) => { await prep(); await page.waitForTimeout(800); const r = await page.evaluate(audit); console.log(`${r.length ? 'FAIL' : 'PASS'} contrast ${label}${r.length ? ' :: ' + r.join(' || ') : ''}`); };
  for (const p of ['/write', '/queue', '/research', '/replies', '/weekly', '/insights', '/library', '/write/settings']) await check(p, async () => { await page.goto(BASE + p); await page.waitForTimeout(2200); });
  await check('/library preview', async () => { await page.goto(BASE + '/library'); await page.waitForTimeout(2200); await page.getByRole('button').filter({ has: page.locator('img') }).first().click(); });
  await check('palette', async () => { await page.keyboard.press('Escape'); await page.keyboard.press('Control+k'); });
  await check('palette hover row', async () => { await page.keyboard.press('ArrowDown'); });
  await check('? sheet', async () => { await page.keyboard.press('Escape'); await page.mouse.click(700, 880); await page.keyboard.press('Shift+Slash'); });
  await browser.close(); })();
