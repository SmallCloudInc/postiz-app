// SMA-103 preload (node -r /sma103/fake-x.cjs) for sma103-backend and
// sma103-orchestrator. Nothing reaches X: both containers are only on the
// --internal network sma103-internal (no route out) and pin the X hosts to
// 127.0.0.1. This stub answers the X provider's own publish call instead:
// POST https://api.x.com/2/tweets gets a fake tweet id and its body is logged
// to /sma103-log/x-calls.log; any other X call is refused and logged.
const fs = require('fs');
const log = (e) => {
  try {
    fs.appendFileSync('/sma103-log/x-calls.log', JSON.stringify({ at: new Date().toISOString(), pid: process.pid, ...e }) + '\n');
  } catch {}
};
const realFetch = globalThis.fetch;
let n = 0;
globalThis.fetch = async (url, init = {}) => {
  const href = String(url?.url || url);
  if (/^https:\/\/((api|upload)\.)?(x|twitter)\.com\//.test(href)) {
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
// the reply target lookup (XProvider.replyTargetExists), answered from the id:
// ...404 is deleted or hidden (errors, no data), ...503 is X unreachable
try {
  const V2 = require('/app/node_modules/twitter-api-v2/dist/cjs/v2/client.v2.read').default;
  V2.prototype.singleTweet = async (id) => {
    log({ call: `GET /2/tweets/${id}` });
    if (id.endsWith('503')) throw new Error('fake-x: X is unreachable');
    return id.endsWith('404') ? { errors: [{ title: 'Not Found Error' }] } : { data: { id, text: '' } };
  };
} catch (e) {
  log({ call: 'singleTweet not stubbed', error: e.message });
}
log({ call: 'preload', argv: process.argv.slice(1).join(' ') });
