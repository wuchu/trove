import WebSocket from 'ws';
const list = await (await fetch('http://127.0.0.1:9444/json/list')).json();
const dy = list.find((t) => t.type === 'page' && t.url.includes('douyin.com'));
if (!dy) {
  console.log('no douyin target yet');
  process.exit(1);
}
const ws = new WebSocket(dy.webSocketDebuggerUrl, { perMessageDeflate: false });
let id = 0;
const pending = new Map();
ws.on('message', (raw) => {
  const m = JSON.parse(String(raw));
  if (m.id && pending.has(m.id)) {
    const w = pending.get(m.id);
    pending.delete(m.id);
    if (m.error) w.rej(new Error(JSON.stringify(m.error)));
    else w.res(m.result);
  }
});
await new Promise((r) => ws.on('open', r));
const send = (method, params = {}) =>
  new Promise((res, rej) => {
    const mid = ++id;
    ws.send(JSON.stringify({ id: mid, method, params }));
    pending.set(mid, { res, rej });
  });
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
  if (r.exceptionDetails) throw new Error(String(r.exceptionDetails.exception?.description));
  return r.result.value;
};
await send('Runtime.enable');
const out = await ev(`(() => {
  const svg = document.querySelector('[data-trove-portrait="entry"] svg');
  if (!svg) return 'no entry svg (hover a portrait video first)';
  const b = svg.getBBox();
  const vb = svg.viewBox.baseVal;
  return JSON.stringify({ bbox: [b.x, b.y, b.width, b.height],
    center: [Math.round((b.x + b.width / 2) * 10) / 10, Math.round((b.y + b.height / 2) * 10) / 10],
    viewCenter: [vb.x + vb.width / 2, vb.y + vb.height / 2] });
})()`);
console.log(out);
ws.close();
