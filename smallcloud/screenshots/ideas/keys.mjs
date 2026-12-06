// Real key presses (keyDown with text, keyUp), sent back to back over CDP:
// node keys.mjs <cdp url> <text>. agent-browser's type and keyboard type
// inject text without key events, which loses the caret in a dialog.
const [url, text] = process.argv.slice(2);
const ws = new WebSocket(url);
let n = 0;
const waiting = new Map();
const send = (method, params = {}, sessionId) =>
  new Promise((r) => { waiting.set(++n, r); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });
ws.onmessage = (e) => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m.result); };
await new Promise((r) => (ws.onopen = r));
const { targetInfos } = await send('Target.getTargets');
const page = targetInfos.find((t) => t.type === 'page' && t.url.startsWith('http://localhost:4285'));
const { sessionId } = await send('Target.attachToTarget', { targetId: page.targetId, flatten: true });
const all = [];
for (const c of text) {
  const key = c === '\n' ? { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' } : { key: c, text: c };
  all.push(send('Input.dispatchKeyEvent', { type: 'keyDown', ...key }, sessionId), send('Input.dispatchKeyEvent', { type: 'keyUp', key: key.key }, sessionId));
}
await Promise.all(all);
ws.close();
