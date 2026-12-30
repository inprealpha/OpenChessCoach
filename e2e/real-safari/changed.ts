// What an impatient person does, in the real Safari, filmed: node e2e/real-safari/impatient.ts <udid> <folder> [parts]
// The page also writes down what it was touched with and what stood on it, frame by frame.
import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { webRoot } from '../../packages/backend/src/runtime.ts';
import { startVerifyInstance, type VerifyInstance } from '../../packages/backend/src/verify/instance.ts';
import { playedGames } from '../fixtures/played-games.ts';
import { IPhone } from './iphone-film.ts';

const [udid, folder, only] = process.argv.slice(2) as [string, string, string?];
const wifi = Object.values(networkInterfaces()).flat().find((i) => i?.family === 'IPv4' && !i.internal)?.address ?? '127.0.0.1';
const simctl = (...args: string[]) => execFileSync('xcrun', ['simctl', ...args], { encoding: 'utf8' });

let log = '';
const probe = `<!doctype html><meta name=viewport content="width=device-width"><style>
body{margin:0;font:14px sans-serif;background:#eee} .g{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:6px} .b{height:78px;border-top:3px solid red;background:#cde;position:relative}
.auto{overflow-y:auto}.contain{overscroll-behavior:contain}.mask{mask-image:linear-gradient(black 60%,transparent)} .hid{overflow:hidden}
.held .swap{overflow:hidden} .tr{transform:translateZ(0)}
::view-transition-group(*),::view-transition-old(*),::view-transition-new(*){animation:none} ::view-transition-old(*){display:none}
</style><div class=g id=g></div><script>
const long='<br>x'.repeat(12);
document.getElementById('g').innerHTML=[['1 plain',''],['2 auto long','auto',1],['3 auto short','auto'],['4 auto swap long','auto swap',1],['5 mask','mask'],['6 mask auto long','mask auto',1],['7 hidden long','hid',1],['8 auto contain long','auto contain',1],['9 auto long moved','auto mv',1],['10 layer','tr']].map(([t,c,l])=>'<div class="b '+c+'">'+t+(l?long:'')+'</div>').join('');
document.querySelector('.mv').scrollTop=30;
const mode=location.search.slice(1);
setTimeout(()=>{document.documentElement.classList.add('held');document.startViewTransition(async()=>{document.documentElement.classList.remove('held');if(mode==='b')document.getElementById('g').innerHTML='gone';await new Promise(r=>setTimeout(r,2500));document.body.style.background='#cfc'})},3500);
</script>`;
const listener = createServer((req, res) => {
  if (req.url?.startsWith('/probe')) return void res.writeHead(200, { 'content-type': 'text/html' }).end(probe);
  let body = '';
  req.on('data', (d) => (body += d)).on('end', () => { if (body && log) appendFileSync(log, body + '\n'); res.writeHead(200, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }).end(); });
}).listen(8099, '0.0.0.0');

/** Runs in the page. */
const recorder = (where: string, slow: number) => {
  const lines: string[] = [];
  const note = (what: string, more: unknown = '') => void lines.push(`${Date.now()} ${what} ${typeof more === 'string' ? more : JSON.stringify(more)}`);
  setInterval(() => { if (lines.length) void fetch(where, { method: 'POST', body: lines.splice(0).join('\n'), keepalive: true }).catch(() => {}); }, 250);
  if (slow) {
    const Real = window.WebSocket;
    window.WebSocket = class extends Real {
      override set onmessage(f: ((e: MessageEvent) => void) | null) { this.addEventListener('message', (e) => setTimeout(() => f?.(e), slow)); }
    } as typeof WebSocket;
  }
  const name = (e: EventTarget | null) => e instanceof Element ? `${e.tagName}|${(e.closest('a,button')?.getAttribute('aria-label') ?? e.closest('a,button')?.textContent ?? e.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 50)}` : String(e);
  for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'click']) addEventListener(t, (e) => note(t, `${name(e.target)} @${Math.round((e as MouseEvent).clientX)},${Math.round((e as MouseEvent).clientY)}`), true);
  for (const t of ['visibilitychange']) document.addEventListener(t, () => note(t, document.visibilityState));
  for (const t of ['hashchange', 'pageshow', 'pagehide', 'blur', 'focus', 'error']) addEventListener(t, (e) => note(t, (e as ErrorEvent).message ?? location.hash));
  addEventListener('popstate', (e) => note('popstate', `${location.hash} ua=${String(e.hasUAVisualTransition)}`), true);
  addEventListener('unhandledrejection', (e) => note('rejected', String(e.reason)));
  const start = document.startViewTransition?.bind(document);
  if (start) document.startViewTransition = ((f: () => Promise<void>) => { note('hold'); const t = start(f); t.updateCallbackDone.finally(() => note('hold-over')).catch(() => {}); return t; }) as typeof document.startViewTransition;
  let was = '', last = performance.now();
  const frame = () => {
    const now = performance.now();
    if (now - last > 120) note('gap', `${Math.round(now - last)}ms`);
    last = now;
    const m = document.querySelector('main');
    const h = [...(m?.querySelectorAll('h1') ?? [])].find((x) => x.getClientRects().length);
    const b = [...(m?.querySelectorAll('.board') ?? [])].find((x) => x.getClientRects().length)?.getBoundingClientRect();
    const v = visualViewport!;
    const is = JSON.stringify({ at: location.hash.slice(0, 40), h1: h?.textContent?.trim().slice(0, 40), top: h && Math.round(h.getBoundingClientRect().top), y: Math.round(scrollY), board: b && `${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.width)}`, pieces: m?.querySelectorAll('.sq .piece').length, ghost: document.querySelectorAll('.ghost').length, vv: `${Math.round(v.width)}x${Math.round(v.height)}+${Math.round(v.offsetTop)}`, conn: document.querySelector('.conn')?.className.replace(/ ?svelte-\w+/, ''), text: m?.innerText.length });
    if (is !== was) { was = is; note('frame', is); }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
};

/** The app as it is built, with the recorder before everything else. */
function watchedApp(slow = 0): string {
  const dir = mkdtempSync(join(tmpdir(), 'watched-'));
  cpSync(webRoot(), dir, { recursive: true });
  const page = join(dir, 'index.html');
  writeFileSync(page, readFileSync(page, 'utf8').replace('<head>', `<head><script>(${recorder.toString()})(${JSON.stringify(`http://${wifi}:8099/`)}, ${slow})</script>`));
  return dir;
}

type At = [number, number];
const middle = (t: { x: number; y: number; width: number; height: number }): At => [t.x + t.width / 2, t.y + t.height / 2];
type Act = { type: string; duration?: number; x?: number; y?: number; button?: number };
const press = (at: At, ms = 40): Act[] => [{ type: 'pointerMove', duration: 0, x: Math.round(at[0]), y: Math.round(at[1]) }, { type: 'pointerDown', button: 0 }, { type: 'pause', duration: ms }, { type: 'pointerUp', button: 0 }];
const wait = (ms: number): Act => ({ type: 'pause', duration: ms });
const slide = (a: At, b: At, ms: number, then: At = b, more = 0): Act[] => [{ type: 'pointerMove', duration: 0, x: Math.round(a[0]), y: Math.round(a[1]) }, { type: 'pointerDown', button: 0 }, { type: 'pointerMove', duration: ms, x: Math.round(b[0]), y: Math.round(b[1]) }, ...(more ? [{ type: 'pointerMove', duration: more, x: Math.round(then[0]), y: Math.round(then[1]) }] : []), { type: 'pointerUp', button: 0 }];

type Ctx = { phone: IPhone; app: VerifyInstance; url: string; w: number; h: number; film: (name: string, act: () => Promise<void>) => Promise<void>; say: (what: string) => void; back: (ms?: number) => Act[]; go: (hash: string, ms?: number) => Promise<void> };

const DAY = 86_400_000;
const sams = Array.from({ length: 6 }, (_, i) => ({ url: `https://www.chess.com/game/live/7000${i}`, uuid: `sam-${i}`, rules: 'chess', end_time: 0, pgn: `[White "x${i}"]\n[Black "Sam"]\n[Result "1-0"]\n\n1. e4 h5 2. d4 a5 1-0` }));
let month = '';
const site: typeof fetch = async (input) => {
  const url = String(input instanceof Request ? input.url : input);
  await sleep(700);
  if (url.endsWith('/sam/stats')) return Response.json({ chess_rapid: { last: { rating: 815 } } });
  if (url.endsWith('/sam/games/archives')) return Response.json({ archives: [month] });
  if (url === month) return Response.json({ games: sams });
  return Response.json({ message: 'not found' }, { status: 404 });
};
function beaten(app: VerifyInstance): void {
  const played = new Date(app.app.context.clock.now().getTime() - DAY);
  for (const g of sams) g.end_time = played.getTime() / 1000;
  month = `https://api.chess.com/pub/player/sam/games/${played.toISOString().slice(0, 7).replace('-', '/')}`;
  const add = (id: string, white: string, black: string) => app.app.db.prepare(`INSERT INTO games (kind, source, source_id, pgn, start_fen, moves, white, black, player_side, result, opening, played_at, imported_at, date_known)
    SELECT kind, 'chesscom', ?, pgn, start_fen, moves, ?, ?, 'black', '1-0', opening, ?, imported_at, 1 FROM games WHERE id = 1`).run(id, white, black, played.toISOString());
  add('g2', 'Sam', 'Me'); add('g3', 'Bartholomew_The_Great', 'Me');
}
const lostId = (app: VerifyInstance) => (app.app.db.prepare("SELECT id FROM games WHERE player_side = 'white' AND white = 'Us' ORDER BY played_at DESC, id DESC").get() as { id: number }).id;
const find = (day: string, text: string) => ({ kind: 'reply', show: { day, move: '3. Qg4', find: true }, reply: { text } }) as never;
const says = (text: string) => ({ kind: 'reply', reply: { text } }) as never;
async function looked(app: VerifyInstance): Promise<void> {
  for (let i = 0; i < 90 && (app.app.db.prepare('SELECT count(*) AS n FROM game_turns').get() as { n: number }).n < 45; i++) await sleep(1000);
}
/** The desktop looks through the games once somebody is there. */
const played = (app: VerifyInstance) => playedGames(app as never);

const parts: Record<string, { seed?: (app: VerifyInstance) => Promise<void> | void; act: (c: Ctx) => Promise<void> }> = {
  probe: { act: async ({ phone, film }) => {
    for (const m of ['a', 'b']) await film(`probe-${m}`, async () => { phone.open(`http://${wifi}:8099/probe?${m}`); await sleep(8500); });
  } },
  fresh: { act: async ({ phone, url, film, say }) => {
    for (let i = 0; i < 4; i++) for (const to of ['/', '/engine-game', '/board']) {
      try { phone.quit(); } catch { /* not running */ } await sleep(2500);
      await film(`fresh-${to.slice(1) || 'menu'}`, async () => { say(`open ${to}`); phone.open(`${url}/?f=${i}${to.length}#${to}`); await sleep(6000); });
    }
  } },
  form: { seed: beaten, act: async ({ phone, film, say, go }) => {
    const tap = async (n: string | RegExp, ms = 1200) => { say(`tap ${String(n)}`); await phone.tap(n); await sleep(ms); };
    await go('/', 2500);
    const play = middle(await phone.find(/^Play a game/));
    await film('form-opens', async () => { say('tap'); await phone.tapAt(...play); await sleep(2500); });
    await phone.write('form');
    await go('/', 2000);
    await film('form-opens-again', async () => { say('tap'); await phone.tapAt(...play); await sleep(2500); });
    await film('sam', async () => { await tap('Sam', 3500); await tap('Somebody else', 1200); });
    await phone.write('somebody-else');
    await film('low-box', async () => { const box = middle(await phone.find('Their username')); say('box'); await phone.tapAt(...box); await sleep(1800); await phone.picture('low-keyboard'); for (let i = 0; i < 6; i++) await phone.type('\b'); await phone.type('nobody\n'); await sleep(3500); });
    await phone.write('low-nobody');
    await go('/engine-game?somebody=1', 2500);
    await film('typed', async () => {
      const box = middle(await phone.find('Their username')); say('box'); await phone.tapAt(...box); await sleep(1500);
      say('type'); for (let i = 0; i < 6; i++) await phone.type('\b'); await phone.type('nobody\n'); await sleep(3500);
    });
    await phone.write('nobody');
    await film('typed-sam', async () => {
      const box = middle(await phone.find('Their username')); say('box'); await phone.tapAt(...box); await sleep(1200);
      for (let i = 0; i < 8; i++) await phone.type('\b'); await phone.type('sam\n'); await sleep(4000);
    });
    await phone.write('found');
    await film('start', async () => { await tap('Start the Engine Game', 2500); say('e4'); await phone.tapMove('e2e4').catch((e) => say(String(e).slice(0, 100))); await sleep(3000); });
  } },
  topics: { seed: played, act: async ({ phone, app, film, say, go, w, h }) => {
    await looked(app); await go('/games', 1000);
    const tap = async (n: string | RegExp, ms = 1200) => { say(`tap ${String(n)}`); await phone.tap(n); await sleep(ms); };
    const up = async (by = 0.5) => { say('scroll'); await phone.fingers(slide([w / 2, h * 0.75], [w / 2, h * (0.75 - by)], 500)); await sleep(1200); };
    await go('/', 3000);
    await phone.write('menu');
    await film('ask-about', async () => { await tap(/^Ask about your play/, 2500).catch(async () => go('/profile?ask=1', 2500)); });
    await phone.write('profile');
    app.coach.script(find('28 August 2025', 'White to move. Something of yours can be taken, and something can be won. What would you play here?'));
    await film('forks', async () => { const box = middle(await phone.find('Your question')); say('box'); await phone.tapAt(...box); await sleep(1500); await phone.type('Teach me forks\n'); await sleep(4500); });
    await phone.write('board');
    await film('tried', async () => { say('wrong'); await phone.tapMove('d1g4'); await sleep(2500); await tap('Try again', 1500); say('right'); await phone.tapMove('b1c3'); await sleep(2500); });
    app.coach.script(find('26 August 2025', 'And here?'));
    await film('another', async () => { await tap('Another one', 4000); await tap('Show the move', 2500); await tap(/^Next/, 1200); });
    await phone.write('shown');
    app.coach.script(says('It hits the queen and develops a piece at the same time, so White wins time.'));
    await film('ask', async () => { const box = middle(await phone.find('Your question')); say('box'); await phone.tapAt(...box); await sleep(1800); await phone.picture('keyboard'); say('type'); await phone.type('Why is that good?\n'); await sleep(4500); });
    await phone.write('answered');
    app.coach.script(says('You give up too early.'));
    await film('ask-again', async () => { const box = middle(await phone.find('Your question')); say('box'); await phone.tapAt(...box); await sleep(1500); await phone.type('And why do I lose?\n'); await sleep(4500); });
    await film('close', async () => { await tap('Close the board', 1800); });
    await phone.write('closed');
  } },
  way: { act: async ({ phone, film, say, go }) => {
    await go('/review/1', 2500);
    await film('review-made', async () => { say('start'); await phone.tap('Start the Review', { timeout: 60_000 }); await sleep(12_000); });
    await phone.write('moment');
    await film('way', async () => {
      for (let i = 0; i < 6; i++) {
        const next = await phone.find(/^(Next key moment|Game summary)$/, { type: 'Button', timeout: 2500 }).catch(() => null);
        if (!next) break;
        say(`next ${next.name}`); await phone.tapAt(...middle(next)); await sleep(2200);
      }
    });
    await phone.write('summary');
    await film('to-menu', async () => { say('menu'); await phone.tap('Main menu'); await sleep(2500); });
  } },
  about: { seed: played, act: async ({ phone, app, film, say, go }) => {
    await looked(app);
    const tap = async (n: string | RegExp, ms = 1200) => { say(`tap ${String(n)}`); await phone.tap(n); await sleep(ms); };
    await go(`/review/${lostId(app)}?view=score&start=1&ply=0`, 9000);
    await phone.write('summary');
    await film('ask', async () => { await tap('Ask', 1500); });
    app.coach.script(find('28 August 2025', 'What would you play here?'));
    await film('quiz', async () => { const box = middle(await phone.find(/^Your (Why Question|question)$/)); say('box'); await phone.tapAt(...box); await sleep(1500); await phone.type('Quiz me\n'); await sleep(4500); });
    await phone.write('board');
    app.coach.script(find('26 August 2025', 'And here?'));
    await film('another', async () => { say('right'); await phone.tapMove('b1c3'); await sleep(2500); await tap('Another one', 4000); await tap('Back to the Review', 2000); });
    await phone.write('back');
  } },
  menu: { seed: async (app) => { await played(app); beaten(app); }, act: async ({ phone, app, film, say, go, w, h }) => {
    await looked(app); await go('/games', 1000);
    await go('/', 3500);
    await phone.write('menu');
    for (const [name, row] of [['lessons', /^Lessons/], ['puzzles', /^Puzzles/], ['games', /^Your games/], ['play', /^Play a game/], ['chances', 'Choose your move'], ['ask', /^Ask about/], ['latest', /Review$/]] as const) {
      const t = await phone.find(row, { timeout: 3000 }).catch(() => null);
      if (!t) { say(`no ${name}`); continue; }
      await film(`menu-${name}`, async () => { say('tap'); await phone.tapAt(...middle(t)); await sleep(2500); say('swipe back'); await phone.edge(w * 0.85, h / 2); await sleep(2200); });
      await go('/', 1500);
    }
  } },
};

let failed = 0;
for (const name of only ? only.split(',') : Object.keys(parts)) {
    const app = await startVerifyInstance({ seed: 'default', host: '0.0.0.0', webRoot: watchedApp(), chunkDelayMs: 40, fetch: site });
  await parts[name]!.seed?.(app);
  const url = app.url.replace('127.0.0.1', wifi);
  mkdirSync(join(folder, name), { recursive: true });
  const phone = await IPhone.start(udid, join(folder, name));
  try {
    phone.open(`${url}/#pair=${app.code}`);
    await phone.find(/^Lessons/, { timeout: 60_000 });
    if (await phone.has('Close', 1500)) await phone.tap('Close').catch(() => {});
    const { width: w, height: h } = (await phone.things())[0]!;
    log = join(folder, name, 'page.log');
    const say = (what: string) => appendFileSync(log, `${Date.now()} >>> ${what}\n`);
    await parts[name]!.act({
      phone, app, url, w, h, say,
      film: async (n, act) => { say(`FILM ${n}`); await phone.film(n, async () => { say('rolling'); await act(); }); await sleep(400); say(`END ${n}`); },
      back: (ms = 300) => slide([1, h / 2], [w * 0.85, h / 2], ms),
      go: async (hash, ms = 2500) => { phone.open(`${url}/#${hash}`); await sleep(ms); },
    });
    console.log(`ok      ${name}`);
  } catch (error) {
    failed++;
    console.log(`FAILED  ${name}: ${(error as Error).message.replaceAll(app.code, '…')}`);
  }
  log = '';
  simctl('ui', udid, 'appearance', 'light');
  await app.stop().catch(() => {});
}
listener.close();
process.exit(failed ? 1 : 0);
