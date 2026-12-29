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
import { IPhone } from './iphone.ts';

const [udid, folder, only] = process.argv.slice(2) as [string, string, string?];
const wifi = Object.values(networkInterfaces()).flat().find((i) => i?.family === 'IPv4' && !i.internal)?.address ?? '127.0.0.1';
const simctl = (...args: string[]) => execFileSync('xcrun', ['simctl', ...args], { encoding: 'utf8' });

let log = '';
const listener = createServer((req, res) => {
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
const parts: Record<string, (c: Ctx) => Promise<void>> = {
  async back({ phone, film, say, back, go, w, h }) {
    for (const [name, row] of [['lessons', /^Lessons/], ['games', /^Your games/], ['chances', 'Choose your move'], ['puzzles', /^Puzzles/]] as const) {
      await go('/');
      const at = middle(await phone.find(row));
      await film(`back-from-${name}`, async () => {
        say('tap'); await phone.tapAt(...at); await sleep(2200);
        say('swipe back'); await phone.edge(w * 0.85, h / 2); await sleep(2500);
        say('tap'); await phone.tapAt(...at); await sleep(2200);
        say('swipe back low'); await phone.edge(w * 0.6, h * 0.8); await sleep(2500);
        say('swipe forward'); await phone.fingers(slide([w - 1, h / 2], [w * 0.2, h / 2], 250)); await sleep(2200);
        say('swipe, then not'); await phone.fingers(slide([1, h / 2], [w * 0.5, h / 2], 300, [4, h / 2], 300)); await sleep(1500);
        say('tap and swipe at once'); await phone.edge(w * 0.85, h / 2); await sleep(1500);
        await phone.fingers(press(at), [wait(190), ...back(200)]); await sleep(2000);
      });
    }
    await go('/games');
    const game = middle(await phone.find(/^Review: /));
    await film('back-from-review', async () => {
      say('tap'); await phone.tapAt(...game); await sleep(5000);
      say('swipe back'); await phone.fingers(slide([1, h * 0.8], [w * 0.8, h * 0.8], 300)); await sleep(2500);
    });
  },
  async cold({ phone, url, film, say }) {
    for (let i = 0; i < 12; i++) {
      const way = i % 2 ? 'shelf' : 'plain';
      try {
        const open = async (then: string) => { phone.open(`${url}/?${way}=${i}${then}#/`); await sleep(7000); say(`opened ${way} ${i}${then}`); };
        await open('a');
        const puzzles = middle(await phone.find(/^Puzzles/));
        await film(`${way}-puzzles`, async () => { say('tap'); await phone.tapAt(...puzzles); await sleep(2200); });
        await open('b');
        await phone.tap(/^Lessons/); await sleep(6000);
        const home = middle(await phone.find(/^OpenChessCoach/, { type: 'Link' }).catch(() => phone.find('OpenChessCoach')));
        await film(`${way}-menu`, async () => { say('home'); await phone.tapAt(...home); await sleep(1800); });
      } catch (error) { say(`round ${i} ${(error as Error).message.slice(0, 900)}`); }
    }
  },
  async twice({ phone, film, say, go }) {
    for (const [name, row] of [['lessons', /^Lessons/], ['games', /^Your games/], ['chances', 'Choose your move'], ['puzzles', /^Puzzles/], ['game', /^(Play|Engine Game)/], ['board', /^Board/]] as const) {
      await go('/');
      const t = await phone.find(row, { timeout: 4000 }).catch(() => null);
      if (!t) { say(`no ${name}`); continue; }
      const at = middle(t);
      await film(`twice-${name}`, async () => {
        say('two taps 130 ms apart'); await phone.fingers(press(at), [wait(130), ...press(at)]); await sleep(2500);
        await go('/', 1500);
        say('two taps 300 ms apart'); await phone.fingers(press(at), [wait(300), ...press(at)]); await sleep(2500);
      });
    }
    await go('/');
    const [a, b] = [middle(await phone.find(/^Lessons/)), middle(await phone.find(/^Puzzles/))];
    await film('two-rows', async () => { say('Lessons then Puzzles'); await phone.fingers(press(a), [wait(160), ...press(b)]); await sleep(3000); });
  },
  async moves({ phone, film, say, go, back, w, h }) {
    await go('/board');
    const sq = Object.fromEntries((await phone.things()).map((t) => [/^([a-h][1-8]), /.exec(t.name)?.[1], t] as const).filter(([k]) => k).map(([k, t]) => [k, middle(t)])) as Record<string, At>;
    const s = (name: string) => sq[name]!;
    await film('quick-moves', async () => {
      say('four moves without a pause');
      await phone.fingers(...['e2', 'e4', 'e7', 'e5', 'g1', 'f3', 'b8', 'c6'].map((x, i) => [wait(1 + i * 150), ...press(s(x))])); await sleep(1500);
      say('two fingers'); await phone.fingers(slide(s('d2'), s('d4'), 600), [wait(150), ...slide(s('d7'), s('d5'), 300)]); await sleep(1500);
      say('second finger taps in a drag'); await phone.fingers(slide(s('f1'), s('c4'), 900), [wait(300), ...press(s('b1'))]); await sleep(1500);
      say('back in the middle of a move'); await phone.fingers([...press(s('d1')), wait(60), ...back(200)]); await sleep(2000);
    });
    await go('/board');
    await film('left-in-a-drag', async () => {
      say('home during a drag'); await Promise.all([phone.fingers(slide(s('d2'), s('e5'), 2500)).catch(() => {}), sleep(1200).then(() => phone.home())]);
      await sleep(1500); await phone.back(); await sleep(2000);
      say('locked during a drag'); await Promise.all([phone.fingers(slide(s('d2'), s('e5'), 2500)).catch(() => {}), sleep(1200).then(() => phone.lock())]);
      await sleep(2000); await phone.unlock(); await sleep(1500); await phone.back(); await sleep(2500);
    });
    await go('/board');
    await film('turned-in-a-drag', async () => {
      say('turn'); await phone.turn('LANDSCAPE'); await sleep(1500); await phone.turn('PORTRAIT'); await sleep(1500);
      say('turn while opening'); await go('/lessons', 0); await phone.turn('LANDSCAPE'); await sleep(800); await go('/board', 0); await phone.turn('PORTRAIT'); await sleep(2000);
    });
    void w; void h;
  },
  async keyboard({ phone, app, film, say, go }) {
    void app;
    await go('/review/1', 1000);
    await phone.tap('Start the Review', { timeout: 60_000 });
    await sleep(2500);
    await phone.tap(/^(Ask|Say) why/);
    await sleep(1500);
    const box = middle(await phone.find(/./, { type: 'TextField', timeout: 3000 }).catch(() => phone.find(/./, { type: 'TextView' })));
    await film('keyboard-up', async () => {
      say('box'); await phone.tapAt(...box); await sleep(1500);
      say('type and send'); await phone.type('Why is that better?\n'); await sleep(500);
    });
    await film('answer-with-keyboard', async () => {
      const again = middle(await phone.find(/./, { type: 'TextField', timeout: 3000 }).catch(() => phone.find(/./, { type: 'TextView' })));
      say('box again'); await phone.tapAt(...again); await sleep(700);
      say('send, box at once'); await phone.type('And why not the other move?\n'); await phone.tapAt(...again); await sleep(5000);
      say('turn with the keyboard'); await phone.turn('LANDSCAPE'); await sleep(1500); await phone.picture('sideways-keyboard'); await phone.turn('PORTRAIT'); await sleep(1500);
      say('home and back with the keyboard'); await phone.home(); await sleep(1000); await phone.back(); await sleep(2000);
    });
    await phone.picture('after');
  },
  async away({ phone, film, say, go }) {
    await go('/engine-game');
    await phone.tap('Start the Engine Game');
    await phone.find(/Your move/);
    await phone.tapMove('e2e4'); await sleep(4000);
    await film('locked', async () => { say('lock'); await phone.lock(); await sleep(45_000); await phone.unlock(); await sleep(500); await phone.back(); say('back'); await sleep(6000); });
    await film('app-switch', async () => { for (let i = 0; i < 3; i++) { await phone.home(); await phone.back(); await sleep(600); } await sleep(2500); });
    await go('/lessons', 2000);
    const { width, height } = (await phone.things())[0]!;
    await phone.fingers(slide([width / 2, height * 0.7], [width / 2, height * 0.3], 300)); await sleep(1200);
    await film('locked-lessons', async () => { await phone.lock(); await sleep(40_000); await phone.unlock(); await sleep(500); await phone.back(); say('back'); await sleep(6000); });
  },
  async asleep({ phone, app, film, say, go, back }) {
    await go('/', 1000); await sleep(60_000);
    const rows: [string, At][] = [];
    for (const [n, r] of [['chances', 'Choose your move'], ['games', /^Your games/], ['puzzles', /^Puzzles/], ['lessons', /^Lessons/]] as const) rows.push([n, middle(await phone.find(r))]);
    await film('the-computer-goes', async () => { await sleep(500); say('gone'); await app.stop(); await sleep(6000); });
    for (const [n, at] of rows) await film(`asleep-${n}`, async () => { say('tap'); await phone.tapAt(...at); await sleep(3500); say('back'); await phone.fingers(back()); await sleep(2500); });
  },
  async dark({ phone, film, say, go, back }) {
    await go('/board');
    await film('turns-dark', async () => { say('dark'); simctl('ui', phone.udid, 'appearance', 'dark'); await sleep(2500); });
    await go('/');
    const at = middle(await phone.find(/^Lessons/));
    await film('dark-screens', async () => { await phone.tapAt(...at); await sleep(2000); say('back'); await phone.fingers(back()); await sleep(2000); say('reload'); await go('/games', 2500); });
    simctl('ui', phone.udid, 'appearance', 'light');
  },
};
parts.slowly = (c) => parts.back!(c);

let failed = 0;
for (const name of only ? only.split(',') : Object.keys(parts)) {
  const slow = name === 'slowly' ? 1200 : 0;
  const app = await startVerifyInstance({ seed: 'default', host: '0.0.0.0', webRoot: watchedApp(slow), chunkDelayMs: 40 });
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
    await parts[name]!({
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
