// SMA-104 preload for sma104-backend and sma104-orchestrator. Nothing reaches
// X: both are only on the --internal network sma104-internal and pin the X
// hosts to 127.0.0.1. This stub answers the publish call (POST /2/tweets),
// the send's lookup (singleTweet) and the syndication endpoint, and logs them;
// any other X call is refused.
const fs = require('fs');
const log = (e) => {
  try {
    fs.appendFileSync('/sma104-log/x-calls.log', JSON.stringify({ at: new Date().toISOString(), ...e }) + '\n');
  } catch {}
};
const realFetch = globalThis.fetch;
let n = 0;
globalThis.fetch = async (url, init = {}) => {
  const href = String(url?.url || url);
  if (href.startsWith('https://cdn.syndication.twimg.com/tweet-result?')) {
    const id = new URL(href).searchParams.get('id');
    log({ call: `syndication ${id}`, token: new URL(href).searchParams.get('token'), headers: Object.keys(init.headers || {}) });
    if (id.endsWith('555')) return new Promise((_, no) => init.signal?.addEventListener('abort', () => no(init.signal.reason)));
    const [status, body] = syndication(id);
    return new Response(JSON.stringify(body), { status });
  }
  if (/^https:\/\/([a-z.-]+\.)?((x|twitter)\.com|twimg\.com)\//.test(href)) {
    if (href === 'https://api.x.com/2/tweets' && init.method === 'POST') {
      const id = `19960790000000${String(++n).padStart(5, '0')}`;
      log({ call: 'POST /2/tweets', body: JSON.parse(init.body), answered: id });
      return new Response(JSON.stringify({ data: { id, text: '' } }), { status: 201, headers: { 'Content-Type': 'application/json' } });
    }
    log({ call: `${init.method || 'GET'} ${href}`, refused: true });
    throw new Error(`fake-x: ${href} is not stubbed`);
  }
  return realFetch(url, init);
};
const svg = (body) => 'data:image/svg+xml;base64,' + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="192">${body}</svg>`).toString('base64');
const bars = svg('<rect width="256" height="192" fill="#edf1ff"/><path d="M40 160V90M90 160V60M140 160V110M190 160V40" stroke="#2747d1" stroke-width="24"/>');
const line = svg('<rect width="256" height="192" fill="#e6f4ec"/><path d="M20 150L80 110L140 120L230 40" stroke="#1d7a4c" stroke-width="8" fill="none"/>');
const face = svg('<rect width="256" height="192" fill="#8f5f00"/><circle cx="128" cy="80" r="40" fill="#fff4db"/><circle cx="128" cy="190" r="70" fill="#fff4db"/>');
const POST = `30 days of agent-drafted posts:

Week 1: 70 drafts, 9 shipped &amp; forgotten
Week 2: a "no" button, with a reason
Week 3: the reasons became the prompt
Week 4: 41% shipped

The fix was saying what "good" means &lt;in writing&gt;

How do you decide? https://t.co/link END OF THE POST https://t.co/pic`;
const LONG = 'Calendars are where post ideas go to die. Change my mind. Every team I have worked with fills one in on Monday and ignores it by Wednesday, because a date is a promise about a day you know nothing about yet, and a queue only ever asks what goes next, which is a question you can https://t.co/pic';
// the syndication endpoint's answer, by the end of the id: 111 a post with two
// images, 222 a long one (cut, with note_tweet) with a video and a picture
// that won't load, 333 X answers 503, 404 gone, 555 no answer
const syndication = (id) => {
  if (id.endsWith('404')) return [404, {}];
  if (id.endsWith('333')) return [503, {}];
  const first = id.endsWith('111');
  return [200, {
    __typename: 'Tweet', id_str: id, text: first ? POST : LONG,
    ...(first ? {} : { note_tweet: { id: 'x' } }),
    created_at: new Date(Number(BigInt(id) >> 22n) + 1288834974657).toISOString(),
    favorite_count: first ? 1840 : 96, conversation_count: first ? 37 : 14,
    user: first
      ? { name: 'Ada Kowalski', screen_name: 'adak', profile_image_url_https: face }
      : { name: 'J. Reyes', screen_name: 'jreyes', profile_image_url_https: 'https://pbs.twimg.com/blocked.jpg' },
    entities: { urls: [{ url: 'https://t.co/link', expanded_url: 'https://example.com/drafts' }], media: [{ url: 'https://t.co/pic' }] },
    mediaDetails: first
      ? [{ type: 'photo', media_url_https: bars, ext_alt_text: 'Drafts shipped per week' }, { type: 'photo', media_url_https: line, ext_alt_text: 'Ship rate' }]
      : [{ type: 'video', media_url_https: line }],
  }];
};
// the check before a send (SMA-69), the only X API read left. One with fields
// would be a read to show a post: there is none any more, so it is refused.
try {
  const V2 = require('/src/node_modules/twitter-api-v2/dist/cjs/v2/client.v2.read').default;
  V2.prototype.singleTweet = async (id, options) => {
    log({ call: `API GET /2/tweets/${id}`, for: options ? 'post' : 'send check', ...(options ? { refused: true } : {}) });
    if (options) throw new Error('fake-x: no API read shows a post');
    return id.endsWith('404') ? { errors: [{ title: 'Not Found Error' }] } : { data: { id, text: '' } };
  };
} catch (e) {
  log({ call: 'singleTweet not stubbed', error: e.message });
}
