import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import type { NewerVersion } from '@chess-coach/shared/protocol';
import { FakeClock } from '../src/clock.ts';
import { openDb, setMeta } from '../src/db.ts';
import { isNewer, NewestVersion, updateLine } from '../src/newest.ts';
import { appVersion } from '../src/runtime.ts';
import { client, instance } from './helpers.ts';

const DAY = 86_400_000;
const ADDRESS = 'https://github.test/releases/latest';
const redirect = (tag: string) => new Response(null, { status: 302, headers: { location: `https://github.test/releases/tag/${tag}` } });

const folders: string[] = [];
afterEach(() => {
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function desktop(version: string, answer: () => Response) {
  folders.push(mkdtempSync(join(tmpdir(), 'newest-')));
  const db = openDb(folders.at(-1)!);
  const clock = new FakeClock();
  const asked: { url: string; init?: RequestInit }[] = [];
  const told: NewerVersion[] = [];
  const state = { answer };
  const newest = new NewestVersion({
    db, clock, version, address: ADDRESS, onNewer: (n) => told.push(n),
    fetch: async (url, init) => {
      asked.push({ url: String(url), ...(init ? { init } : {}) });
      return state.answer();
    },
  });
  return { db, clock, asked, told, state, newest };
}

it('knows which version came out later, betas too', () => {
  const inOrder = ['0.5.3', '0.6.0-rc.1', '1.0.0-beta.1', '1.0.0-beta.2', '1.0.0-beta.10', '1.0.0-rc.1', '1.0.0', '1.0.1-beta.1', '1.0.1', '1.0.10', '1.2.0'];
  for (const [i, a] of inOrder.entries()) for (const [j, b] of inOrder.entries()) expect(isNewer(a, b), `${a} after ${b}`).toBe(i > j);
  for (const odd of ['', 'latest', '9', '9.9.9-', '9.9.9; rm -rf ~', '<b>9.9.9</b>']) expect(isNewer(odd, '1.0.0')).toBe(false);
});

it('names a newer version and never its own or an older one', async () => {
  const old = desktop('1.0.0-beta.1', () => redirect('v1.0.0-beta.2'));
  await old.newest.look();
  expect(old.newest.newer()).toEqual({ version: '1.0.0-beta.2', ...updateLine() });
  expect(old.told).toEqual([old.newest.newer()]);
  for (const version of ['1.0.0-beta.2', '1.0.0']) {
    const current = desktop(version, () => redirect('v1.0.0-beta.2'));
    await current.newest.look();
    expect([current.newest.newer(), current.told]).toEqual([undefined, []]);
  }
});

it('asks once a day at most, also after a restart, and sends nothing about the Player', async () => {
  const d = desktop('1.0.0', () => redirect('v1.0.0'));
  await d.newest.look();
  d.clock.advance(DAY - 1);
  await d.newest.look();
  const { db, clock } = d;
  const again: string[] = [];
  const restarted = new NewestVersion({ db, clock, version: '1.0.0', address: ADDRESS, onNewer: () => undefined, fetch: async (url) => (again.push(String(url)), redirect('v1.0.1')) });
  await restarted.look();
  expect([d.asked.length, again.length]).toEqual([1, 0]);
  expect(d.asked[0]).toMatchObject({ url: ADDRESS, init: { method: 'HEAD', redirect: 'manual' } });
  expect(d.asked[0]!.init).not.toHaveProperty('headers');
  expect(d.asked[0]!.init).not.toHaveProperty('body');
  clock.advance(1);
  await restarted.look();
  expect(restarted.newer()?.version).toBe('1.0.1');
  // A clock that was put back asks again rather than never.
  clock.advance(-30 * DAY);
  await restarted.look();
  expect(again).toHaveLength(2);
});

it('says nothing without an answer it understands, keeps what it knew, and tries again after a failure', async () => {
  const d = desktop('1.0.0', () => { throw new TypeError('fetch failed'); });
  await d.newest.look();
  await d.newest.look();
  expect(d.asked).toHaveLength(2);
  d.state.answer = () => redirect('v1.1.0');
  await d.newest.look();
  for (const odd of [new Response('Sign in to the Wi-Fi'), new Response(null, { status: 503 }), redirect('maia3-5m-v1'), redirect('v9.9.9%22;calc')]) {
    d.clock.advance(DAY);
    d.state.answer = () => odd;
    await d.newest.look();
    expect(d.newest.newer()?.version).toBe('1.1.0');
  }
});

it('goes on when the answer can’t be saved', async () => {
  const d = desktop('1.0.0', () => redirect('v1.1.0'));
  d.db.exec('PRAGMA query_only = 1');
  await expect(d.newest.look()).resolves.toBeUndefined();
  expect(d.newest.newer()).toBeUndefined();
});

it('shows the lines of INSTALL.md, which the release check runs', () => {
  const lines = [...readFileSync(new URL('../../../INSTALL.md', import.meta.url), 'utf8').matchAll(/```sh\r?\n(.+?)\r?\n```/g)].map((m) => m[1]);
  // The two after them remove the app.
  expect(lines.slice(0, 2)).toEqual([updateLine('linux').line, updateLine('win32').line]);
  expect(updateLine('darwin')).toEqual(updateLine('linux'));
});

it('tells a device when it connects, and asks nobody without an address', async () => {
  const fetched: string[] = [];
  const quiet = await instance({ fetch: async (url) => (fetched.push(String(url)), redirect('v99.0.0')) });
  expect((await (await client(quiet)).request('hello', { client: 'test' })).newer).toBeUndefined();
  expect(fetched).toEqual([]);
  setMeta(quiet.app.db, 'newest', JSON.stringify({ asked: 0, version: '99.0.0' }));
  const hello = await (await client(quiet)).request('hello', { client: 'test' });
  expect(hello).toMatchObject({ newer: { version: '99.0.0' }, about: expect.stringContaining(`OpenChessCoach ${appVersion()} | `) });
});
