import { startVerifyInstance } from './packages/backend/src/verify/instance.ts';
import { pairUrl } from './packages/backend/src/network.ts';
import { chromium, webkit } from 'playwright';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';
import assert from 'node:assert/strict';
const root = process.env.TMPDIR, data = join(root, 'Previous player'), pkg = process.env.PKGROOT;
const digest = s => createHash('sha256').update(s).digest('hex');
let stage = 'init', main, app, sessions = [], errors = [], oldUrl;
const step = x => { stage = x; console.log(stage); };
// Ignore last-seen timestamps on the four test devices. A change of identity still fails.
const snapshot = () => {
    const db = new DatabaseSync(join(data, 'coach.sqlite'), { readOnly: true });
    const tables = [
        'reviews', 'graded_moves', 'coach_calls', 'games', 'profile', 'devices'
    ];
    const rows = t => db.prepare(t === 'devices' ? 'SELECT id,token_hash,revoked_at FROM devices ORDER BY id' : 'SELECT * FROM ' + t + ' ORDER BY rowid').all();
    try {
        return {
            version: db.prepare('SELECT version FROM schema_version').get().version, integrity: db.prepare('PRAGMA integrity_check').get().integrity_check, foreign: db.prepare('PRAGMA foreign_key_check').all().length, items: tables.map(t => [t, rows(t).length, digest(JSON.stringify(rows(t)))]), fresh: db.prepare("SELECT count(*) AS total FROM sqlite_master WHERE type = 'table' AND name IN ('practice_turns','practice_offers')").get().total
        };
    }
    finally {
        db.close();
    }
};
// The built Linux CLI uses the repository's package-smoke convention. No provider account is required.
const serve = async () => {
    let output = '';
    const cp = spawn(process.execPath, [
        join(pkg, 'package/dist/cli.js'), '--host', '127.0.0.1', '--port', new URL(oldUrl).port, '--data-dir', data, '--no-open', '--coach', 'claude'
    ], {
        cwd: pkg, env: {
            HOME: join(root, 'home'), PATH: '/usr/bin:/bin', TMPDIR: root, CHESS_COACH_CLAUDE: join(root, 'bin/claude'), CHESS_COACH_SKIP_LOGIN_CHECK: '1', NO_COLOR: '1'
        }, stdio: ['ignore', 'pipe', 'pipe']
    });
    app = cp;
    cp.stdout.on('data', d => output += String(d));
    cp.stderr.on('data', d => output += String(d));
    const end = Date.now() + 55000;
    while (!output.includes('Pairing code:') && cp.exitCode === null && Date.now() < end)
        await delay(125);
    if (!output.includes('Pairing code:')) {
        console.log('start failure', cp.exitCode, [
            ...output.matchAll(/(EACCES|EADDRINUSE|SQLITE_[A-Z]+|ERR_[A-Z_]+)/g)
        ].map(m => m[1]).slice(-3));
        throw Error('boot');
    }
    assert.equal((await fetch(oldUrl)).status, 200);
};
const stop = async () => {
    if (!app)
        return;
    const cp = app;
    if (cp.exitCode === null && !cp.signalCode) {
        const closed = once(cp, 'exit');
        cp.kill('SIGINT');
        const f = setTimeout(() => cp.kill('SIGKILL'), 14000);
        await closed;
        clearTimeout(f);
    }
    app = null;
};
// A restart and a reload are different operations. Make both open tabs
// reconnect without a reload first, then test an explicit reload as well.
const reconnect = async () => {
    const acknowledgments = sessions.map(({p}) => p.waitForResponse(
        r => r.url() === oldUrl + '/api/session' && r.ok(), { timeout: 40000 }
    ));
    await Promise.all([...acknowledgments, serve()]);
    for (const {p, id} of sessions) assert.equal(await token(p), id);
    console.log('Both tabs reconnected with their own pairing.');
};
const pause = async (p, fn) => {
    const limit = Date.now() + 21000;
    while (!await p.evaluate(fn)) {
        if (Date.now() >= limit)
            throw Error('sw');
        await delay(100);
    }
};
const token = async (p) => {
    let v = await p.evaluate(() => localStorage.getItem('chess-coach.token'));
    if (!v)
        throw Error('no identity');
    return digest(v);
};
const cState = p => p.evaluate(async () => ({
    cache: (await caches.keys()).filter(x => x.startsWith('chess-coach-')).sort(), active: !!navigator.serviceWorker.controller
}));
const assertSaved = (curr, prev) => {
    assert.equal(curr.version, prev.version + 1);
    assert.equal(curr.fresh, 2);
    assert.equal(curr.integrity, 'ok');
    assert.equal(curr.foreign, 0);
    assert.deepEqual(curr.items, prev.items);
};
// The game starts Review on move 11, before White decides between Bxf7+ and axb4.
const oldPly = 'r1bq1rk1/ppp2ppp/2n5/8/1bBPp3/P4N2/1P3PPP/R1BQ1RK1 w - - 0 11';
const after = 'r1bq1rk1/ppp2ppp/2n5/8/1PBP4/5p2/1P3PPP/R1BQ1RK1 w - - 0 12';
const journey = async (s) => {
    const { p, id, tag, mobile } = s;
    const by = (role, name) => p.getByRole(role, { name, exact: typeof name === 'string' });
    const btn = name => by('button', name);
    const tap = async (e) => mobile ? e.tap() : e.click();
    const go = n => tap(btn(n));
    const play = async (u) => {
        for (let at of [u.slice(0, 2), u.slice(2)])
            await go(new RegExp('^' + at + ','));
    };
    const eqBoard = async (fen) => p.waitForFunction(fen => document.querySelector('.board[data-fen]')?.getAttribute('data-fen') === fen, fen, { timeout: 27000 });
    const openPractice = async () => {
        if (mobile) {
            await go('Review options');
            await tap(by('menuitem', 'Practice'));
        }
        else
            await tap(by('link', 'Practice'));
    };
    const back = () => go('Back to Review');
    step(tag + ' load same address');
    await p.reload();
    await btn('Back to Review').waitFor();
    await back();
    await btn('Review options').waitFor();
    assert(p.url().endsWith('#/review/1?view=score'));
    step(tag + ' open the saved game through Games');
    await p.goto(oldUrl + '/#/games');
    await tap(by('link', /^Open Review: ikatsca/));
    await btn('Review options').waitFor();
    await eqBoard(oldPly);
    assert.equal(await token(p), id);
    step(tag + ' play against automatic reply');
    await play('a3b4');
    await eqBoard(after);
    assert.equal(await by('switch', 'Auto reply').isChecked(), true);
    await go('Retry');
    await eqBoard(oldPly);
    step(tag + ' take both sides');
    await tap(by('switch', 'Auto reply'));
    await play('a3b4');
    await eqBoard('r1bq1rk1/ppp2ppp/2n5/8/1PBPp3/5N2/1P3PPP/R1BQ1RK1 b - - 0 11');
    assert.equal(await by('switch', 'Auto reply').isChecked(), false);
    await btn(/Play .*exf3|Get reply/).first().waitFor();
    await play('e4f3');
    await eqBoard(after);
    await tap(by('switch', 'Auto reply'));
    await back();
    await eqBoard(oldPly);
    step(tag + ' save from the old Italian game');
    await go('Review options');
    await tap(by('menuitem', 'Test my reasoning'));
    await go('The king had to move.');
    await play('f8f7');
    await p.getByText('You showed the move').first().waitFor();
    await go('For another day');
    await go('Save here');
    await btn('Forget this record').waitFor();
    await back();
    await eqBoard(oldPly);
    step(tag + ' test the same question from a second old Review');
    await p.goto(oldUrl + '/#/review/2?view=score');
    await btn('Review options').waitFor();
    await openPractice();
    const offer = by('region', 'Suggested practice');
    await btn('Play as Black').waitFor();
    assert.match(await offer.innerText(), /Could the king stay put/);
    assert(!/Kxf7/.test(await offer.innerText()));
    await go('Play as Black');
    await go('No such move');
    await p.getByText('You ruled it out').first().waitFor();
    await back();
    await btn('Review options').waitFor();
    assert.equal(await token(p), id);
    step(tag + ' update the app cache');
    await p.evaluate(async () => {
        const r = await navigator.serviceWorker.ready;
        await r.update();
    });
    // update() can resolve while the new cache is still being populated.
    // There can be exactly one cache both before and after the switch.
    const until = Date.now() + 30000;
    for (;;) {
        const current = await cState(p);
        if (current.active && current.cache.length === 1 && current.cache[0] !== s.cache[0]) break;
        if (Date.now() > until) throw new Error('The previous cache did not give way to the update.');
        await delay(100);
    }
    s.returning = async () => {
        step(tag + ' restart using browser-local record');
        await p.reload();
        await btn('Review options').waitFor();
        await openPractice();
        await btn('Play as Black').waitFor();
        assert.match(await offer.innerText(), /Could the king stay put/);
        await back();
        assert.equal(await token(p), id);
    };
};
const saved = p => p.evaluate(() => new Promise((resolve, reject) => {
    const db = indexedDB.open('ai-chess-coach', 1);
    db.onerror = () => reject(new Error('open'));
    db.onsuccess = () => {
        const r = db.result.transaction('kv').objectStore('kv').get('reasoning-practice');
        r.onsuccess = () => { resolve(r.result?.data ?? null); db.result.close(); };
        r.onerror = () => reject(new Error('read'));
    };
}));
// Here the desktop process has actually stopped. The browser must answer from its cache.
const offline = async ({ p, tag, id, mobile }) => {
    const b = n => p.getByRole('button', { name: n, exact: true });
    const click = n => mobile ? b(n).tap() : b(n).click();
    step(tag + ' desktop stopped, reloading from cache');
    const initial = await saved(p);
    assert.equal(initial.question, 'stay');
    assert.deepEqual(initial.visits, []);
    await p.clock.setFixedTime(new Date(Date.now() + 3 * 86400000));
    await p.goto(oldUrl + '/#/learn');
    const res = await p.reload();
    assert(res?.fromServiceWorker());
    await click('Try a fresh board');
    await b('Show me').waitFor();
    const board = p.locator('.board[data-fen]:visible').first();
    const f = await board.getAttribute('data-fen');
    assert(f && f !== oldPly);
    const bounds = await board.boundingBox(), screen = p.viewportSize();
    assert(bounds && bounds.width > 150 && bounds.x >= -1 && bounds.y >= -1 && bounds.y + bounds.height < screen.height + 1 && bounds.x + bounds.width < screen.width + 1);
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    step(tag + ' offline help and deletion');
    await click('Show me');
    await click('Record');
    await p.getByText('Asked for help', { exact: true }).first().waitFor();
    const r = await saved(p);
    assert.equal(r.question, 'stay');
    assert.equal(r.visits.length, 1);
    assert.equal(r.visits[0].answer, 'help');
    await click('Forget this record');
    await click('Yes, forget');
    await p.getByText('Question and answers forgotten.').first().waitFor();
    await p.reload();
    assert.equal(await saved(p), null);
    assert.equal(await token(p), id);
    console.log(tag, 'offline help and confirmed removal survived reload');
};
try {
    step('Seed old main');
    main = await startVerifyInstance({ dataDir: data, port: 0 });
    oldUrl = main.url;
    const invoke = (...args) => promisify(execFile)(process.execPath, [
        'packages/backend/src/coachctl/main.ts', ...args, '--url', oldUrl, '--token=' + main.token
    ], { maxBuffer: 8e6, timeout: 130000 });
    await invoke('review', '--game', '1');
    await invoke('import-pgn', '--file', join(root, 'second.pgn'), '--side', 'white');
    await invoke('review', '--game', '2');
    for (const [engine, mobile] of [[chromium, false], [webkit, true]]) {
        const tag = engine.name();
        step(tag + ' pairing on main');
        const b = await engine.launch(!mobile && process.env.UPGRADE_CHROMIUM ? { executablePath: process.env.UPGRADE_CHROMIUM } : {});
        const p = await b.newPage({
            viewport: mobile ? { width: 393, height: 659 } : { width: 1280, height: 800 }, deviceScaleFactor: mobile ? 3 : 1, isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce'
        });
        const s = { tag, b, p, mobile };
        sessions.push(s);
        p.on('pageerror', e => {
            const scope = e.message.includes('/api/session') ? 'session' : 'page';
            errors.push([tag, stage, scope]);
        });
        p.setDefaultTimeout(18000);
        await p.goto(pairUrl(oldUrl, main.code));
        await p.getByRole('navigation', { name: 'Main menu' }).waitFor();
        await p.goto(oldUrl + '/#/review/1');
        await p.getByRole('tab', { name: 'Moves' }).waitFor();
        s.id = await token(p);
        step(tag + ' service worker on main');
        await pause(p, () => navigator.serviceWorker.getRegistration().then(r => !!r?.active));
        await p.reload();
        await p.getByRole('tab', { name: 'Moves' }).waitFor();
        await pause(p, async () => !!navigator.serviceWorker?.controller);
        s.cache = (await cState(p)).cache;
        assert.equal(s.cache.length, 1);
    }
    await main.stop({ keepData: true });
    main = undefined;
    const original = snapshot();
    assert.equal(original.fresh, 0);
    assert.equal(original.items[0][1], 2);
    assert.equal(original.items[2][1], 7);
    console.log('Saved row counts', original.items.map(([t, n]) => [t, n]));
    step('Start the new npm build with the same folder, port and two tabs');
    await reconnect();
    assertSaved(snapshot(), original);
    step('Migration ' + original.version + ' to ' + snapshot().version + ' verified');
    for (const s of sessions)
        await journey(s);
    assertSaved(snapshot(), original);
    step('Restart once more');
    await stop();
    await reconnect();
    for (const s of sessions)
        await s.returning();
    assertSaved(snapshot(), original);
    await stop();
    for (const s of sessions)
        await offline(s);
    step('Reconnect after clearing the record offline');
    await reconnect();
    for (const {p} of sessions) assert.equal(await saved(p), null);
    assertSaved(snapshot(), original);
    console.log('Saved rows match, integrity and foreign keys OK.');
    assert.equal(errors.length, 0);
    step('UPGRADE PASS');
}
catch (e) {
    const where = e.stack?.match(/upgrade[.]mjs:(\d+)/)?.[1];
    console.error('Check failed at', stage, e.name, where, errors);
    process.exitCode = 1;
}
finally {
    for (let s of sessions)
        await s.b.close().catch(() => { });
    if (main)
        await main.stop({ keepData: true });
    await stop();
}
