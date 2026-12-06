// Mock of Social's webhook, in sma101-receiver on the --internal network.
// Like the real routine it answers 401 without the right bearer token. Each
// request's signature is checked with the official standardwebhooks verifier.
const { Webhook } = require('/app/node_modules/standardwebhooks');
const verifier = new Webhook(process.env.TEST_SECRET);
require('http')
  .createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      let signature = 'valid';
      try { verifier.verify(raw, req.headers); } catch { signature = 'INVALID'; }
      const auth = req.headers.authorization;
      const status = auth === `Bearer ${process.env.TEST_TOKEN}` ? 200 : 401;
      console.log(`${new Date().toISOString()} ${status} ${req.headers['webhook-id']} signature=${signature} bearer=${auth ? 'sent' : 'absent'}`);
      res.writeHead(status).end();
    });
  })
  .listen(4000);
