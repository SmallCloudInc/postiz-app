// Test-only stand-in for X's consent page (see fake-x.cjs), on :4396.
// "Authorize app" goes back to the callback URL with a verifier, as X does.
const http = require('http');
http
  .createServer((req, res) => {
    const u = new URL(req.url, 'http://localhost');
    const back = `${u.searchParams.get('cb')}?oauth_token=${u.searchParams.get('oauth_token')}&oauth_verifier=mock-verifier`;
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(
      `<!doctype html><title>Mock X: authorize</title><body style="font-family:sans-serif;padding:40px"><h1>Mock X (local test)</h1><p>Authorize Postiz to use @viper_fx?</p><a id="authorize" href="${back}">Authorize app</a></body>`
    );
  })
  .listen(4396, '127.0.0.1');
