// sma99-edge: publishes sma99-backend (on the --internal network) on :3000,
// passing every request through untouched.
const http = require('http');
http.createServer((req, res) => {
  const up = http.request({ host: 'sma99-backend', port: 3000, method: req.method, path: req.url, headers: req.headers }, (r) => {
    res.writeHead(r.statusCode, r.headers);
    r.pipe(res);
  });
  up.on('error', () => { res.writeHead(502); res.end(); });
  req.pipe(up);
}).listen(3000);
