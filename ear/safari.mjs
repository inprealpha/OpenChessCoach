import { spawn } from 'node:child_process'; import fs from 'node:fs'; import http from 'node:http'; import { setTimeout as sleep } from 'node:timers/promises';
const out = process.argv[2]; http.createServer((q, a) => { a.setHeader('content-type', 'text/html'); a.end(fs.readFileSync('ear/page.html')); }).listen(4478);
const d = spawn('safaridriver', ['-p', '4461'], { stdio: 'inherit' }); let s = '';
const ask = async (m, p, b) => { const a = await fetch('http://127.0.0.1:4461' + s + p, { method: m, body: b && JSON.stringify(b) }); const { value } = await a.json(); if (!a.ok) throw new Error(JSON.stringify(value)); return value; };
try { for (let i = 0; ; i++) try { const o = await ask('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'safari' } } }); s = '/session/' + o.sessionId; break; } catch (e) { if (i > 20) throw e; await sleep(500); }
  await ask('POST', '/url', { url: 'http://localhost:4478/' }); await sleep(3000); const e = await ask('POST', '/element', { using: 'css selector', value: '#go' }); await ask('POST', `/element/${Object.values(e)[0]}/click`, {});
  for (let i = 0; i < 50; i++) { await sleep(1000); if (await ask('GET', '/title') === 'done') break; }
  fs.writeFileSync(out + '/browser-safari.txt', await ask('POST', '/execute/sync', { script: 'return document.body.innerText', args: [] }));
} catch (e) { fs.writeFileSync(out + '/browser-safari.txt', String(e)); } d.kill(); process.exit(0);
