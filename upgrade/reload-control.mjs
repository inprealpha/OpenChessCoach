// Run inside the OpenChessCoach checkout with Node and Playwright WebKit.
// The page has no application code and speaks only to this temporary loopback server.
import { createServer } from 'node:http';
import { once } from 'node:events';
import { webkit } from 'playwright';
import { setTimeout as delay } from 'node:timers/promises';
const server = createServer(async (req, res) => {
    if (req.url === '/api/session') {
        await delay(10);
        res.end('ok');
    }
    else {
        await delay(12);
        res.setHeader('Content-Type', 'text/html');
        res.end('<html><head><title>Reload test</title></head><body>ready</body></html>');
    }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const url = 'http://127.0.0.1:' + server.address().port + '/';
const browser = await webkit.launch();
const p = await browser.newPage({
    viewport: { width: 393, height: 659 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true
});
let match = 0, others = 0, dom = 0, clean = 0;
p.on('pageerror', e => {
    if (/Fetch API cannot load http.*127\.0\.0\.1:\d+\/api\/session due to access control checks\./.test(e.name + ' ' + e.message))
        match++;
    else
        others++;
});
p.on('console', m => { if (m.text() === 'uncaught')
    dom++; });
await p.addInitScript(() => {
    for (const e of ['unhandledrejection', 'error'])
        window.addEventListener(e, () => console.log('uncaught'));
});
try {
    for (const during of [false, true]) {
        match = 0;
        others = 0;
        dom = 0;
        clean = 0;
        await p.goto(url);
        for (let i = 0; i < 16; i++) {
            await p.evaluate(async (during) => {
                const abort = new AbortController();
                const make = async () => {
                    try {
                        const response = await fetch('/api/session', {
                            headers: { authorization: 'test' }, cache: 'no-store', signal: abort.signal
                        });
                        await response.text();
                    }
                    catch { }
                };
                if (during)
                    setInterval(make, 2);
                else
                    await make();
            }, during);
            await delay((i % 5) * 4);
            await p.reload();
            clean++;
        }
        console.log(during ? 'Reload during loopback requests' : 'Reload after response', {
            reloads: clean, matchedDiagnostics: match, otherDiagnostics: others, uncaughtInDocument: dom
        });
    }
}
finally {
    await browser.close();
    server.close();
}
