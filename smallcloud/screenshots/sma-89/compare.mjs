// AC "Numbers match /range for the same period": adds up every page of
// GET /public/v1/reviews/range (API key) on its own and compares it with
// GET /insights (session) for the same days. Exits 1 on any difference.
import { readFileSync } from 'node:fs';
const { SMA89_URL, SMA89_LOG } = process.env;
const read = (f) => readFileSync(`${SMA89_LOG}/${f}`, 'utf8').trim();
const etDay = (ago) => new Date(Date.now() - ago * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
let bad = 0;
for (const days of [7, 30, 60]) {
  const from = etDay(days - 1), to = etDay(0);
  const cards = [];
  let cursor = '', pages = 0;
  do {
    const page = await (await fetch(`${SMA89_URL}/public/v1/reviews/range?from=${from}&to=${to}${cursor && `&cursor=${cursor}`}`, { headers: { Authorization: read('key') } })).json();
    cards.push(...page.posts, ...page.replies); cursor = page.nextCursor || ''; pages++;
  } while (cursor);
  const mine = cards.filter((c) => c.integrationId === 'sma89-x' && c.publishStatus === 'published');
  const add = (list, names) => list.reduce((s, c) => s + names.reduce((x, n) => x + (c.latestStats?.[n] ?? 0), 0), 0);
  const eng = ['likes', 'replies', 'reposts', 'quotes', 'bookmarks'];
  const sums = (list) => ({ published: list.length, withStats: list.filter((c) => c.latestStats?.impressions !== undefined).length, impressions: add(list, ['impressions']), engagements: add(list, eng), profileClicks: add(list, ['profile_clicks']) });
  const got = await (await fetch(`${SMA89_URL}/insights?from=${from}&to=${to}`, { headers: { auth: read('auth') } })).json();
  console.log(`${from} to ${to}: ${cards.length} cards in /range (${pages} page(s)), ${cards.length - mine.length} on another channel`);
  for (const [name, want, have] of [['all', sums(mine), got.totals], ['originals', sums(mine.filter((c) => c.kind === 'post')), got.originals], ['replies', sums(mine.filter((c) => c.kind === 'reply')), got.replies]]) {
    const same = Object.keys(want).every((k) => want[k] === (have[k] ?? 0));
    if (!same) bad++;
    console.log(`  ${name}: /range ${JSON.stringify(want)} ${same ? '= /insights' : `!= /insights ${JSON.stringify(have)}`}`);
  }
}
process.exit(bad ? 1 : 0);
