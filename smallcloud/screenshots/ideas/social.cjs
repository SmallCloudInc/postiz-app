// Stands in for Social's webhook on ideas-internal: checks the bearer token
// and the Standard Webhooks signature, answers 500 to the first try of every
// event, and logs each request to /ideas-log/wakes.log.
const http = require('http'), fs = require('fs'), { Webhook } = require('/node_modules/standardwebhooks');
const seen = new Set(), wh = new Webhook(Buffer.from('ideas-placeholder'), { format: 'raw' });
http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => (body += d)).on('end', () => {
    let signed = true;
    try { wh.verify(body, req.headers); } catch { signed = false; }
    const id = req.headers['webhook-id'], status = seen.has(id) ? 200 : 500;
    seen.add(id);
    fs.appendFileSync('/ideas-log/wakes.log', JSON.stringify({ at: new Date().toISOString(), signed, bearer: req.headers.authorization === 'Bearer ideas-token', answered: status, body: JSON.parse(body) }) + '\n');
    res.writeHead(status).end();
  });
}).listen(4000);
