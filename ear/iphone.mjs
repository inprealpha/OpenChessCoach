import { IPhone } from '../e2e/real-safari/iphone.ts'; import fs from 'node:fs'; import http from 'node:http'; import { setTimeout as sleep } from 'node:timers/promises';
const [udid, out] = process.argv.slice(2); http.createServer((q, a) => { a.setHeader('content-type', 'text/html'); a.end(fs.readFileSync('ear/page.html')); }).listen(4479);
try { const p = await IPhone.start(udid, out + '/shots'); p.open('http://localhost:4479/'); await sleep(5000); let t; for (let i = 0; i < 6; i++) { await p.tap('Speak now'); await sleep(2500); t = (await p.things()).map((t) => t.name).join(' '); if (/"used"/.test(t)) break; } await sleep(20000);
  fs.writeFileSync(out + '/browser-iphone.txt', (await p.things()).map((t) => t.name).filter((n) => /RESULT|voices|Samantha/.test(n)).join('\n').slice(0, 20000)); } catch (e) { fs.writeFileSync(out + '/browser-iphone.txt', String(e)); }
process.exit(0);
