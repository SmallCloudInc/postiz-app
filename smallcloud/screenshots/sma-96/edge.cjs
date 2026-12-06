// sma96-edge: publishes sma96-backend on :3000. While /sma96-log/fail-media
// exists, GET /media answers 500, the way a broken backend would; every
// other request is passed through untouched.
const http = require('http');
const fs = require('fs');
http.createServer((req, res) => {
  if (req.method === 'GET' && /^\/media(\?|$)/.test(req.url) && fs.existsSync('/sma96-log/fail-media')) {
    fs.appendFileSync('/sma96-log/edge.log', `${new Date().toISOString()} 500 ${req.method} ${req.url}\n`);
    res.writeHead(500, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': req.headers.origin || '*',
      'Access-Control-Allow-Credentials': 'true',
    });
    return res.end(JSON.stringify({ statusCode: 500, message: 'Internal server error' }));
  }
  const up = http.request({ host: 'sma96-backend', port: 3000, method: req.method, path: req.url, headers: req.headers }, (r) => {
    res.writeHead(r.statusCode, r.headers);
    r.pipe(res);
  });
  up.on('error', () => { res.writeHead(502); res.end(); });
  req.pipe(up);
}).listen(3000);
