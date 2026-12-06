// node seed-posts.mjs posts | stats
// posts: 60 days of already published posts and sent reply cards, written
//   straight to the throwaway database (state PUBLISHED, so no workflow runs
//   and nothing is sent anywhere).
// stats: their numbers, through the real POST /public/v1/reviews/ingest-stats
//   (which gives the posts their cards), and three verified snapshots through
//   PUT /weekly-reviews/:week/verified. Numbers are made up but repeatable.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const { SMA89_URL, SMA89_LOG } = process.env;
const read = (f) => readFileSync(`${SMA89_LOG}/${f}`, 'utf8').trim();
const sql = (q) => execFileSync('docker', ['exec', '-i', 'sma89-postgres', 'psql', '-U', 'sma89', '-d', 'sma89', '-At', '-v', 'ON_ERROR_STOP=1'], { input: q }).toString().trim();
const q = (v) => (v === null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const org = sql('select id from "Organization" limit 1;');
const TEXTS = [
  'Most posting tools optimise for volume. We optimised for saying no.',
  'Shipped our review board this week. Every post our agent drafts now lands on a card, gets a human yes or no, and only then goes near the queue.',
  'Lesson one: the agent is good at volume, bad at taste.',
  'What a calm writing tool feels like, in one screenshot.',
  '=1+1 is how a spreadsheet reads this post. The CSV export keeps it as text.',
];
// ET wall clock to UTC; the seeded days are all close enough to ask Intl
const utc = (day, time) => {
  const guess = new Date(`${day}T${time}:00Z`);
  const et = new Date(guess.toLocaleString('en-US', { timeZone: 'America/Toronto' }) + ' UTC');
  return new Date(guess.getTime() * 2 - et.getTime());
};
const etDay = (ago) => new Date(Date.now() - ago * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
const posts = [];
for (let ago = 59; ago >= 1; ago--) {
  if (ago % 9 === 5) continue; // missed days, for the streak
  const day = etDay(ago);
  const weekend = [0, 6].includes(new Date(day).getUTCDay());
  const times = weekend ? ['13:07'] : ['08:41', '12:37', '17:06'].slice(0, ago > 30 ? 1 : 1 + (ago % 3));
  times.forEach((time, i) => posts.push({ id: `sma89-p${ago}-${i}`, at: utc(day, time), text: TEXTS[(ago + i) % 5], kind: 'post', n: ago * 7 + i * 13, channel: 'sma89-x', evening: time > '17' }));
  if (ago % 3 === 0) posts.push({ id: `sma89-r${ago}`, at: utc(day, '11:15'), day, text: '@paper the board is the product, the agent is the intern', kind: 'reply', n: ago * 5, channel: 'sma89-x' });
}
posts.push({ id: 'sma89-other-1', at: utc(etDay(3), '10:00'), text: 'A post on another channel', kind: 'post', n: 900, channel: 'sma89-other' });

if (process.argv[2] === 'posts') {
  const row = (p, id, parent, i) => `(${q(id)},'PUBLISHED',${q(p.at.toISOString())},${q(org)},${q(p.channel)},${q(`<p>${p.text}</p>`)},${q(`g-${p.id}`)},${q(parent)},${q(`1996${String(p.n).padStart(12, '0')}${i}`)},${q(`https://x.com/viper_fx/status/1996${String(p.n).padStart(12, '0')}${i}`)},now())`;
  const rows = posts.flatMap((p) => [row(p, p.id, null, 0), ...(p.id.endsWith('p3-0') ? [row(p, `${p.id}-b`, p.id, 1), row(p, `${p.id}-c`, `${p.id}-b`, 2)] : [])]);
  sql(`insert into "Post" (id,state,"publishDate","organizationId","integrationId",content,"group","parentPostId","releaseId","releaseURL","updatedAt") values ${rows.join(',')};`);
  // reply cards as plan-replies stores them: on their ET day's midnight
  const cards = posts.filter((p) => p.kind === 'reply' || p.at > Date.now() - 3 * 864e5).map((p) => `(${q(`c-${p.id}`)},${q(p.id)},${q(org)},${q(JSON.stringify({ A: p.text }))},${q(p.text)},'scheduled',${q(p.kind === 'reply' ? JSON.stringify({ kind: 'reply', plannedText: p.text, targetPostId: `t-${p.n}`, targetUrl: 'https://x.com/paper/status/1', targetText: 'x', authorHandle: 'paper', whyReply: 'x' }) : '{"origin":"compose"}')},${q((p.kind === 'reply' ? utc(p.day, '00:00') : p.at).toISOString())},now())`);
  sql(`insert into "PostReview" (id,"postId","organizationId",variants,"originalText",status,card,"plannedSlot","updatedAt") values ${cards.join(',')};`);
  console.log(`${posts.length} published posts and replies, ${cards.length} with a card, no stats`);
} else {
  const stats = [];
  for (const p of posts.slice(0, -2)) {
    const full = Math.round((p.kind === 'reply' ? 90 : p.evening ? 2600 : 1100) * (0.5 + ((p.n * 37) % 100) / 60));
    for (const [hours, share] of [[1.1, 0.2], [25, 0.7], [170, 1]]) {
      const at = new Date(p.at.getTime() + hours * 36e5);
      if (at > Date.now()) continue;
      const v = Math.round(full * share);
      stats.push({ postId: p.id, capturedAt: at.toISOString(), metrics: { impressions: v, likes: Math.round(v / 45), replies: Math.round(v / 300), reposts: Math.round(v / 500), quotes: Math.round(v / 900), bookmarks: Math.round(v / 200), ...(p.kind === 'post' ? { profile_clicks: Math.round(v / 250) } : {}) } });
    }
  }
  stats.push({ postId: 'sma89-other-1', metrics: { impressions: 99999, likes: 999 } });
  for (let i = 0; i < stats.length; i += 100) {
    const res = await fetch(`${SMA89_URL}/public/v1/reviews/ingest-stats`, { method: 'POST', headers: { Authorization: read('key'), 'Content-Type': 'application/json' }, body: JSON.stringify({ stats: stats.slice(i, i + 100) }) });
    const body = await res.json();
    console.log(`ingest-stats ${res.status}: ${body.updated?.length ?? JSON.stringify(body)} updated, ${body.notFound?.length} not found`);
  }
  for (const [ago, verifiedImpressions, verifiedFollowers] of [[35, 21400, 341], [14, 38800, 359], [1, 54860, 373]]) {
    const day = new Date(etDay(ago));
    const monday = new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10);
    const res = await fetch(`${SMA89_URL}/weekly-reviews/${monday}/verified`, { method: 'PUT', headers: { auth: read('auth'), 'Content-Type': 'application/json' }, body: JSON.stringify({ verifiedImpressions, verifiedFollowers, verifiedAsOf: new Date(Date.now() - ago * 864e5).toISOString() }) });
    console.log(`verified ${monday} ${res.status}`);
  }
}
