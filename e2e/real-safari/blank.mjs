// Temporary: why does a Mac on GitHub show nothing of the app in Safari?
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { mkdirSync } from 'node:fs';
mkdirSync('pictures', { recursive: true });
const page = (extra = '') => `<!doctype html><html><head>${extra}</head><body style="background:#efebe8;font:40px sans-serif"><h1>Hello</h1><p>Words on a page</p><div style="width:200px;height:200px;background:red"></div></body></html>`;
const s = createServer((q, r) => {
  const h = { 'content-type': 'text/html' };
  if (q.url.includes('coop')) Object.assign(h, { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' });
  r.writeHead(200, h); r.end(page());
}).listen(5151);
for (const [n, u] of [['plain', 'http://localhost:5151/plain'], ['coop', 'http://localhost:5151/coop'], ['public', 'https://example.com/'], ['wiki', 'https://en.wikipedia.org/wiki/Chess']]) {
  execFileSync('open', ['-a', 'Safari', u]); await sleep(7000);
  execFileSync('screencapture', ['-x', `pictures/control-${n}.png`]);
}
s.close();
