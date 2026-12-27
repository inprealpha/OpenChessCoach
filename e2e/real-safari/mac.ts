// The Mac's own Safari through safaridriver, which clicks and types as a person does.
//   node e2e/real-safari/mac.ts <folder for pictures>
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { startVerifyInstance } from '../../packages/backend/src/verify/instance.ts';

const folder = process.argv[2] ?? 'pictures';
mkdirSync(folder, { recursive: true });
const PORT = 4460;
const driver = spawn('safaridriver', ['-p', String(PORT)], { stdio: 'inherit' });
const app = await startVerifyInstance({ seed: 'default' });
let session = '';
let shot = 0;
const ELEMENT = 'element-6066-11e4-a52e-4f735466cecf';

async function ask<T>(method: string, path: string, body?: unknown): Promise<T> {
  const answer = await fetch(`http://127.0.0.1:${PORT}${session}${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json' } });
  const { value } = await answer.json() as { value: T & { error?: string; message?: string } };
  if (!answer.ok) throw new Error(`${path}: ${value.error} ${value.message}`.replaceAll(app.code, '…'));
  return value;
}
const run = <T>(script: string, ...args: unknown[]) => ask<T>('POST', '/execute/sync', { script, args });
type Found = Record<string, string>;
async function find(name: RegExp, timeout = 30_000): Promise<Found> {
  for (const until = Date.now() + timeout; ;) {
    const found = await run<Found | null>(`
      const wanted = new RegExp(arguments[0]);
      return [...document.querySelectorAll('button, a[href], input, textarea, [role]')].find((e) => e.checkVisibility() && wanted.test(e.getAttribute('aria-label') ?? e.textContent.trim())) ?? null;`, name.source);
    if (found) return found;
    if (Date.now() > until) throw new Error(`Nothing is called ${name.source}: ${await run<string>('return document.body.innerText.slice(0, 600)')}`);
    await sleep(200);
  }
}
const click = async (name: RegExp) => ask('POST', `/element/${(await find(name))[ELEMENT]}/click`, {});
async function drag(uci: string): Promise<void> {
  const [from, to] = [await find(new RegExp(`^${uci.slice(0, 2)}, `)), await find(new RegExp(`^${uci.slice(2, 4)}, `))];
  await ask('POST', '/actions', { actions: [{ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' }, actions: [
    { type: 'pointerMove', duration: 0, origin: from, x: 0, y: 0 },
    { type: 'pointerDown', button: 0 },
    { type: 'pointerMove', duration: 300, origin: to, x: 0, y: 0 },
    { type: 'pointerUp', button: 0 },
  ] }] });
}
async function picture(name: string): Promise<void> {
  const file = join(folder, `${String(++shot).padStart(2, '0')}-${name}`);
  writeFileSync(`${file}.png`, Buffer.from(await ask<string>('GET', '/screenshot'), 'base64'));
  try {
    execFileSync('screencapture', ['-x', `${file}-screen.png`]);
  } catch {
    console.log('macOS allowed no picture of the whole screen');
  }
}
const go = (hash: string) => run('location.hash = arguments[0]', hash);

let failed = false;
try {
  for (let i = 0; ; i++) {
    try {
      const opened = await ask<{ sessionId: string; capabilities: Record<string, unknown> }>('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'safari' } } });
      session = `/session/${opened.sessionId}`;
      console.log(`Safari ${String(opened.capabilities.browserVersion)}`);
      break;
    } catch (error) {
      if (i === 20) throw error;
      await sleep(500);
    }
  }
  await ask('POST', '/window/rect', { width: 1280, height: 860 });
  await ask('POST', '/url', { url: `${app.url}/#pair=${app.code}` });
  await find(/Second chances/);
  while (!(await run<boolean>("return document.body.innerText.includes('Desktop connected')"))) await sleep(200);
  console.log(JSON.stringify(await run('return { size: [innerWidth, innerHeight], isolated: crossOriginIsolated, shared: typeof SharedArrayBuffer, worker: !!navigator.serviceWorker?.controller, touch: navigator.maxTouchPoints }')));
  await picture('menu');
  await go('#/board');
  await drag('e2e4');
  await click(/^e7, /);
  await click(/^e5, /);
  await sleep(3000);
  await picture('board');
  await go('#/engine-game');
  await click(/^Start the Engine Game/);
  await find(/^e2, white/);
  await sleep(1500);
  await drag('e2e4');
  await sleep(6000);
  await drag('g1f3');
  await sleep(6000);
  await picture('game');
  // Not Settings: it shows the pairing code, and anybody can open these pictures.
  for (const [name, hash] of [['second-chances', '#/second-chances'], ['review', '#/review/1'], ['lessons', '#/lessons'], ['lesson', '#/lesson/caro-kann'], ['puzzles', '#/puzzles'], ['profile', '#/profile']] as const) {
    await go(hash);
    await sleep(4000);
    if (name === 'review') {
      await click(/^Start the Review/);
      await sleep(4000);
    }
    if (name === 'lesson') {
      await click(/^Start the Lesson/);
      await sleep(1500);
      await click(/^c7, /);
      await click(/^c6, /);
      await sleep(2500);
    }
    await picture(name);
  }
  console.log('ok');
} catch (error) {
  failed = true;
  console.log(`FAILED ${(error as Error).message}`);
  await picture('failed').catch(() => {});
}
await ask('DELETE', '').catch(() => {});
driver.kill();
await app.stop();
process.exit(failed ? 1 : 0);
