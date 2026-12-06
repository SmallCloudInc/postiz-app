// QA-only preload (node -r /qa/fake-x.cjs) for qa-backend and qa-orchestrator.
// Nothing reaches X: these containers also sit on an --internal Docker network
// with no route out. This stub keeps the X provider's own calls answering:
// - OAuth 1.0a connect/reconnect (generateAuthLink, login, v2.me), as in
//   sma-81/mock-x.cjs; the consent page is mock-x-authorize.cjs on :4396.
// - fetch to api.x.com / api.twitter.com: POST /2/tweets gets a fake id,
//   anything else is refused. Every call is logged to /qa-log/x-calls.log.
const fs = require('fs');
const log = (e) => { try { fs.appendFileSync('/qa-log/x-calls.log', JSON.stringify({ at: new Date().toISOString(), pid: process.pid, ...e }) + '\n'); } catch {} };
const realFetch = globalThis.fetch;
let n = 0;
globalThis.fetch = async (url, init = {}) => {
  const href = String(url?.url || url);
  if (/^https:\/\/(api\.)?(x|twitter)\.com\//.test(href)) {
    if (href === 'https://api.x.com/2/tweets' && init.method === 'POST') {
      const id = `19960690000000${String(++n).padStart(5, '0')}`;
      log({ call: 'POST /2/tweets', body: JSON.parse(init.body), answered: id });
      return new Response(JSON.stringify({ data: { id, text: '' } }), { status: 201, headers: { 'Content-Type': 'application/json' } });
    }
    log({ call: `${init.method || 'GET'} ${href}`, refused: true });
    throw new Error(`fake-x: ${href} is not stubbed`);
  }
  return realFetch(url, init);
};
const { TwitterApi } = require(require.resolve('twitter-api-v2', { paths: ['/app/apps/backend', '/app/apps/orchestrator', '/app/libraries/nestjs-libraries', '/app'] }));
const ME = { id: process.env.MOCK_X_USER_ID || 'qa-x-viper-internal', username: 'viper_fx', name: 'QA Viper', verified: false, profile_image_url: '' };
TwitterApi.prototype.generateAuthLink = async function (callback) {
  const token = `mock-${Date.now()}`;
  log({ call: 'generateAuthLink', callback });
  return { url: `http://localhost:4396/authorize?oauth_token=${token}&cb=${encodeURIComponent(callback)}`, oauth_token: token, oauth_token_secret: 'mock-secret' };
};
TwitterApi.prototype.login = async function (verifier) {
  log({ call: 'login', verifier });
  const client = new TwitterApi('mock-bearer');
  client.v2.me = async () => { log({ call: 'v2.me' }); return { data: ME }; };
  return { client, accessToken: 'mock-access-token', accessSecret: 'mock-access-secret' };
};
log({ call: 'preload', argv: process.argv.slice(1).join(' ') });
