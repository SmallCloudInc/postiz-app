// SMA-102 preload (node -r /sma102/fake-x.cjs) for sma102-backend and
// sma102-orchestrator. Nothing reaches X: both containers are only on the
// --internal network sma102-internal (no route out) and pin the X hosts to
// 127.0.0.1. This stub answers the X provider's own publish call instead:
// POST https://api.x.com/2/tweets gets a fake tweet id and its body is logged
// to /sma102-log/x-calls.log; any other X call is refused and logged.
const fs = require('fs');
const log = (e) => {
  try {
    fs.appendFileSync('/sma102-log/x-calls.log', JSON.stringify({ at: new Date().toISOString(), pid: process.pid, ...e }) + '\n');
  } catch {}
};
const realFetch = globalThis.fetch;
let n = 0;
const refused = new Set();
globalThis.fetch = async (url, init = {}) => {
  const href = String(url?.url || url);
  if (/^https:\/\/((api|upload)\.)?(x|twitter)\.com\//.test(href)) {
    if (href === 'https://api.x.com/2/tweets' && init.method === 'POST') {
      const { text = '' } = JSON.parse(init.body);
      // [refuse]: X says no, the first time; [slow]: X takes 6 seconds
      if (text.includes('[refuse]') && !refused.has(text)) {
        refused.add(text);
        log({ call: 'POST /2/tweets', body: JSON.parse(init.body), answered: 403 });
        return new Response(JSON.stringify({ status: 403, detail: 'You are not allowed to create a Tweet with duplicate content.' }), { status: 403, headers: { 'Content-Type': 'application/json' } });
      }
      const id = `19960790000000${String(++n).padStart(5, '0')}`;
      log({ call: 'POST /2/tweets', body: JSON.parse(init.body), answered: id });
      if (text.includes('[slow]')) await new Promise((r) => setTimeout(r, 6000));
      return new Response(JSON.stringify({ data: { id, text: '' } }), { status: 201, headers: { 'Content-Type': 'application/json' } });
    }
    log({ call: `${init.method || 'GET'} ${href}`, refused: true });
    throw new Error(`fake-x: ${href} is not stubbed`);
  }
  return realFetch(url, init);
};
// the reply target lookup (XProvider.replyTargetExists), answered from the id:
// ...404 is deleted or hidden (errors, no data), ...503 is X unreachable
try {
  const V2 = require('/src/node_modules/twitter-api-v2/dist/cjs/v2/client.v2.read').default;
  V2.prototype.singleTweet = async (id) => {
    log({ call: `GET /2/tweets/${id}` });
    if (id.endsWith('503')) throw new Error('fake-x: X is unreachable');
    return id.endsWith('404') ? { errors: [{ title: 'Not Found Error' }] } : { data: { id, text: '' } };
  };
} catch (e) {
  log({ call: 'singleTweet not stubbed', error: e.message });
}
log({ call: 'preload', argv: process.argv.slice(1).join(' ') });
