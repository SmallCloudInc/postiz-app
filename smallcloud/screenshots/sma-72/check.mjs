// Reads every page of /public/v1/reviews/range for from..to, then reads each
// ET day of it with get_review (/public/v1/reviews?date=) and checks every
// card has the same values in both, apart from the fields only the range
// adds. Usage: node check.mjs <url> <apiKey> <from> <to> [kind] [nocompare]
const [url, key, from, to, kind = 'all', mode] = process.argv.slice(2);
const headers = { Authorization: key };
const get = async (path) => {
  const res = await fetch(url + path, { headers });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status} ${await res.text()}`);
  return res.json();
};

const posts = [];
const replies = [];
let cursor = null;
let pages = 0;
do {
  const page = await get(
    `/public/v1/reviews/range?from=${from}&to=${to}&kind=${kind}` +
      (cursor ? `&cursor=${cursor}` : '')
  );
  pages++;
  posts.push(...page.posts);
  replies.push(...page.replies);
  console.log(
    `page ${pages}: ${page.posts.length} posts, ${page.replies.length} replies, ` +
      `first ${page.posts[0]?.boardDate ?? page.replies[0]?.boardDate}, nextCursor ${page.nextCursor ? 'yes' : 'null'}`
  );
  cursor = page.nextCursor;
} while (cursor);

const ids = [...posts, ...replies].map((c) => c.postId);
console.log(
  `${from} to ${to} kind=${kind}: ${pages} pages, ${posts.length} posts, ${replies.length} replies, ` +
    `${new Set(ids).size} distinct (duplicates: ${ids.length - new Set(ids).size}), ` +
    `backfilled: ${posts.filter((p) => p.backfilled).length}, ` +
    `replies in posts: ${posts.filter((p) => p.kind !== 'post').length}, ` +
    `posts in replies: ${replies.filter((r) => r.kind !== 'reply').length}`
);
if (mode === 'nocompare') process.exit(0);

// the order: date then slot
const slots = [...posts, ...replies].map((c) => c.plannedSlot);
const sorted = (list) =>
  list.every((c, i) => i === 0 || list[i - 1].plannedSlot <= c.plannedSlot);
console.log(`posts in date and slot order: ${sorted(posts)}, replies: ${sorted(replies)}`);

const ONLY_RANGE = ['boardDate', 'plannedSlotET', 'publishDateET', 'publishStatus', 'hook', 'finalText', 'edited'];
// kind is only added to post cards; replies have it in get_review too
const strip = (card) =>
  JSON.stringify(Object.fromEntries(Object.entries(card).filter(([k]) => !ONLY_RANGE.includes(k) && !(k === 'kind' && card.kind === 'post'))));
let days = 0;
let same = 0;
const diffs = [];
const seen = new Set();
for (let d = new Date(from + 'T00:00:00Z'); d <= new Date(to + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) {
  const date = d.toISOString().slice(0, 10);
  const day = await get(`/public/v1/reviews?date=${date}&timezone=America/Toronto`);
  days++;
  const pairs = [
    ...(kind === 'reply' ? [] : day.posts.map((c) => [c, posts])),
    ...(kind === 'post' ? [] : day.replies.map((c) => [c, replies])),
  ];
  for (const [card, list] of pairs) {
    seen.add(card.postId);
    const ranged = list.find((c) => c.postId === card.postId);
    if (!ranged) diffs.push(`${date} ${card.postId}: missing from the range`);
    else if (ranged.boardDate !== date) diffs.push(`${card.postId}: boardDate ${ranged.boardDate}, get_review day ${date}`);
    else if (strip(ranged) !== JSON.stringify(card)) diffs.push(`${card.postId}: values differ`);
    else same++;
  }
}
const extra = ids.filter((id) => !seen.has(id));
console.log(
  `get_review, ${days} days: ${same} cards identical to the range, ` +
    `${diffs.length} differences, ${extra.length} cards in the range and in no day`
);
for (const d of [...diffs, ...extra].slice(0, 10)) console.log('  ' + d);
