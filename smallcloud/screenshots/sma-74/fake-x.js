// Stand-in for X on the throwaway SMA-74 stack, preloaded into the backend
// and the orchestrator with NODE_OPTIONS=--require. Nothing reaches X:
// - POST https://api.x.com/2/tweets (XProvider.finalizePost) is answered with
//   a fake tweet id, and its body is logged to $FAKE_X_LOG, so the run shows
//   exactly what would have been sent (text, reply.in_reply_to_tweet_id).
// - client.v2.singleTweet (XProvider.replyTargetExists) answers from the id:
//   ...404 is a deleted tweet (X returns errors, no data), ...503 throws
//   (X unreachable), any other id exists.
const fs = require('fs');
const log = (entry) =>
  fs.appendFileSync(
    process.env.FAKE_X_LOG || '/tmp/sma74-x-calls.log',
    JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n'
  );

const realFetch = globalThis.fetch;
let next = 0;
globalThis.fetch = async (url, init = {}) => {
  const href = String(url?.url || url);
  if (href.startsWith('https://api.x.com/') || href.startsWith('https://api.twitter.com/')) {
    if (href === 'https://api.x.com/2/tweets' && init.method === 'POST') {
      const id = `199606900000000${String(++next).padStart(4, '0')}`;
      log({ call: 'POST /2/tweets', body: JSON.parse(init.body), answered: id });
      return new Response(JSON.stringify({ data: { id, text: '' } }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    log({ call: `${init.method || 'GET'} ${href}`, refused: true });
    throw new Error(`fake-x: ${href} is not stubbed`);
  }
  return realFetch(url, init);
};

const TwitterApiv2ReadOnly = require('twitter-api-v2/dist/cjs/v2/client.v2.read').default;
TwitterApiv2ReadOnly.prototype.singleTweet = async function (id) {
  log({ call: `GET /2/tweets/${id}` });
  if (id.endsWith('503')) {
    throw new Error('fake-x: X is unreachable');
  }
  if (id.endsWith('404')) {
    return {
      errors: [
        { value: id, detail: `Could not find tweet with id: [${id}].`, title: 'Not Found Error' },
      ],
    };
  }
  return { data: { id, text: `Target tweet ${id}`, edit_history_tweet_ids: [id] } };
};
