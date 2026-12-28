// node ear/browser.mjs <out> <channel...>
import { chromium, webkit } from 'playwright'; import fs from 'node:fs'; import http from 'node:http';
const s = http.createServer((q, a) => a.end(fs.readFileSync('ear/page.html'))).listen(4477);
const [out, ...ch] = process.argv.slice(2);
for (const c of ch) { try { const b = c === 'webkit' ? await webkit.launch({ headless: false }) : await chromium.launch({ channel: c, headless: false, ignoreDefaultArgs: ['--mute-audio'] }); const p = await b.newPage(); await p.goto('http://localhost:4477/'); await p.waitForTimeout(3000); await p.click('#go'); await p.waitForFunction('document.title==="done"', null, { timeout: 60000 }); fs.writeFileSync(`${out}/browser-${c}.txt`, b.version() + '\n' + await p.textContent('#out')); await b.close(); } catch (e) { fs.writeFileSync(`${out}/browser-${c}.txt`, String(e)); } }
s.close(); process.exit(0);
