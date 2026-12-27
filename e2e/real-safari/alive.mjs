// Temporary: does Safari lose a POST sent just as Node closes the idle connection (5 s)?
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { networkInterfaces } from 'node:os';
const ip = Object.values(networkInterfaces()).flat().find((i) => i.family === 'IPv4' && !i.internal).address;
const N = 24;
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
for (let i = 0; i < N; i++) http.createServer((q, r) => { q.resume(); q.on('end', () => { r.writeHead(200, cors); r.end('{}'); }); }).listen(19100 + i, '0.0.0.0');
let done;
const finished = new Promise((r) => (done = r));
http.createServer((q, r) => {
  if (q.url === '/report') { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => { r.end(); console.log(b); if (b.includes('END')) done(); }); return; }
  r.writeHead(200, { 'content-type': 'text/html' });
  r.end(`<h1>alive</h1><script>
    const lost = {}; let sent = 0;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const say = (t) => fetch('/report', { method: 'POST', body: t }).catch(() => fetch('/report', { method: 'POST', body: t }));
    async function lane(i) {
      const gap = i < 4 ? 1000 : 4980 + (i - 4) * 5;
      const post = () => fetch('http://${ip}:' + (19100 + i), { method: 'POST', body: '{}' });
      await post().catch(() => {});
      for (let k = 0; k < 24; k++) { await wait(gap); sent++; await post().catch((e) => { (lost[gap] ??= []).push(e.message); }); }
    }
    Promise.all(Array.from({ length: ${N} }, (_, i) => lane(i))).then(() => say('END sent ' + sent + ' lost ' + JSON.stringify(lost)));
  </script>`);
}).listen(19099, '0.0.0.0', () => execFileSync('xcrun', ['simctl', 'openurl', process.argv[2], `http://${ip}:19099/`]));
await Promise.race([finished, new Promise((r) => setTimeout(r, 300_000))]);
process.exit(0);
