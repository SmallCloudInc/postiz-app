// Stands in for magpie's image server on ideas-internal: checks the bearer
// key, logs each tool call to /ideas-log/images.log, and answers as
// /ideas-log/images-mode says: ok, slow (a "not ready" answer first), partial
// (every third image fails), fail (all of them) or hang (never answers).
const http = require('http'), fs = require('fs'), zlib = require('zlib');
const colours = [[38, 64, 168], [198, 184, 242], [196, 228, 212], [240, 196, 150], [60, 60, 70], [232, 120, 110]];
const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; };
const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), n = Buffer.alloc(4), s = Buffer.alloc(4); n.writeUInt32BE(data.length); s.writeUInt32BE(crc(b)); return Buffer.concat([n, b, s]); };
const png = ([r, g, b], w = 640, h = 360) => {
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = 0.8 + (0.2 * (x + y)) / (w + h); rows.set([r * k, g * k, b * k], y * (1 + w * 3) + 1 + x * 3); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]).toString('base64');
};
let n = 0;
const jobs = {};
http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => (body += d)).on('end', async () => {
    if (req.headers.authorization !== 'Bearer ideas-image-key') return res.writeHead(401).end('no key');
    const { id, method, params } = JSON.parse(body);
    const send = (result) => res.writeHead(200, { 'Content-Type': 'application/json', 'mcp-session-id': 'ideas' }).end(JSON.stringify({ jsonrpc: '2.0', id, result }));
    if (method !== 'tools/call') return id ? send({}) : res.writeHead(202).end();
    const mode = fs.existsSync('/ideas-log/images-mode') ? fs.readFileSync('/ideas-log/images-mode', 'utf8').trim() : 'ok';
    fs.appendFileSync('/ideas-log/images.log', JSON.stringify({ mode, name: params.name, ...params.arguments }) + '\n');
    const image = (i) => send({ content: [{ type: 'text', text: 'Generated with codex/gpt-image-2. ' }, { type: 'image', mimeType: 'image/png', data: png(colours[i % colours.length]) }] });
    if (params.name === 'generation_result') return setTimeout(() => image(jobs[params.arguments.id]), 1500 + 2500 * (jobs[params.arguments.id] % 3));
    const i = n++;
    if (mode === 'hang') return;
    if (mode === 'fail' || (mode === 'partial' && i % 3 === 1)) return send({ isError: true, content: [{ type: 'text', text: 'the model refused' }] });
    if (mode === 'slow') { jobs[`job_${i}00000`] = i; return send({ content: [{ type: 'text', text: `Not ready yet. Call generation_result with id "job_${i}00000"` }] }); }
    setTimeout(() => image(i), 800);
  });
}).listen(4100);
