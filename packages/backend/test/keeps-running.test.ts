// What a desktop meets that no request asks for: a full disk, a program the system blocks, another
// Wi-Fi, a month of a thousand games. The app goes on, and says what is wrong.
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os, { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { fetchPastYear } from '../src/imports/new-games.ts';
import { CHESSCOM, fetchGamesSince } from '@chess-coach/shared/sites';
import { updateProfile } from '../src/profile.ts';
import { ownCloudflared, startCloudflared, TunnelManager, type TunnelStarter } from '../src/tunnel.ts';
import { client, instance } from './helpers.ts';

const game = (n: number) => ({
  url: `https://www.chess.com/game/live/${n}`, uuid: `game-${n}`, rules: 'chess', end_time: Date.UTC(2026, 0, 2) / 1000 + n,
  pgn: '[White "Owner"]\n[Black "Rival"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 1-0\n',
});
/** A chess.com with one month of games. */
const monthOf = (count: number) => (async (input) => {
  const url = String(input);
  return Response.json(url.endsWith('/archives') ? { archives: [`${CHESSCOM}/pub/player/owner/games/2026/01`] } : { games: Array.from({ length: count }, (_, n) => game(n)) });
}) as typeof fetch;

describe('a full disk', () => {
  it('stops nothing but saving, and the Player is told why', async () => {
    const app = await instance({ seed: 'empty' });
    const { db } = app.app;
    const c = await client(app);
    const pasted = { pgn: `[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 {${'long '.repeat(3000)}} e5 1-0`, playerSide: 'white' as const };
    // SQLite's own words for a full disk: the file may not grow, and has no room left inside.
    db.exec('VACUUM; PRAGMA max_page_count = 1');
    await expect(c.request('games.importPgn', pasted)).rejects.toThrow('The disk of your desktop is full');
    // Not one write goes through, not even counting the request that failed.
    db.exec('PRAGMA query_only = 1');
    await expect(c.request('games.importPgn', pasted)).rejects.toThrow('Something went wrong');
    expect(await c.request('games.list', {})).toMatchObject({ total: 0 });
    db.exec('PRAGMA query_only = 0; PRAGMA max_page_count = 1000000');
    expect(await c.request('games.importPgn', pasted)).toMatchObject({ duplicate: false });
  });

  it('doesn’t stop the app when games nobody waits for can’t be saved', async () => {
    const log: string[] = [];
    const app = await instance({ seed: 'empty', fetch: monthOf(300), log: (line) => log.push(line) });
    updateProfile(app.app.db, { rating: { site: 'chesscom', username: 'Owner', rating: 1500, pool: 'chess_rapid' } });
    const now = app.clock.now().getTime();
    app.app.db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('look:chesscom:owner', JSON.stringify({ through: now + 60 * 86_400_000, askAgain: 0, failures: 0 }));
    // Nothing can be saved from here on, not even that it failed.
    app.app.db.exec("CREATE TRIGGER no_room BEFORE UPDATE ON meta BEGIN SELECT RAISE(ABORT, 'no room'); END");
    expect(fetchPastYear(app.app.context)).toBe(true);
    await expect.poll(() => fetchPastYear(app.app.context) && log.join('\n')).toContain('Games of the past year');
  });
});

describe('the tunnel', () => {
  const folder = () => {
    const dir = mkdtempSync(join(tmpdir(), 'occ-tunnel-'));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    mkdirSync(dirname(ownCloudflared(dir)), { recursive: true });
    return dir;
  };
  const manager = (dataDir: string, starter?: TunnelStarter) => new TunnelManager({ localUrl: 'http://127.0.0.1:1', dataDir, onChange: () => {}, log: () => {}, ...(starter ? { starter } : {}) });

  it.skipIf(process.platform === 'win32')('says so when the system won’t run cloudflared, and the app goes on', async () => {
    const dir = folder();
    const program = ownCloudflared(dir);
    writeFileSync(program, '#!/bin/sh\nexit 1\n', { mode: 0o644 });
    const tunnel = manager(dir);
    await expect(tunnel.start()).rejects.toThrow('doesn’t let cloudflared run');
    expect(tunnel.state()).toMatchObject({ enabled: true, status: 'error' });
    // A file the download left half done would fail for good.
    expect(existsSync(program)).toBe(false);
  });

  it.skipIf(process.platform === 'win32')('ends a cloudflared that is still starting when the box is unticked or the app stops', async () => {
    const dir = folder();
    const started = join(dir, 'started');
    writeFileSync(ownCloudflared(dir), `#!/bin/sh\ntrap 'rm "${started}"; exit 0' TERM\ntouch "${started}"\nwhile :; do sleep 0.05; done\n`);
    chmodSync(ownCloudflared(dir), 0o755);
    const tunnel = manager(dir, startCloudflared);
    const starting = tunnel.start();
    await expect.poll(() => existsSync(started)).toBe(true);
    await tunnel.stop();
    await starting;
    expect(tunnel.state()).toEqual({ enabled: false, status: 'off', url: null });
    await expect.poll(() => existsSync(started)).toBe(false);
  });

  it('doesn’t run the cloudflared of the computer the games came from', async () => {
    vi.stubEnv('PATH', '');
    onTestFinished(() => void vi.unstubAllEnvs().unstubAllGlobals());
    const theirs = process.platform;
    const dir = folder();
    writeFileSync(ownCloudflared(dir), 'a program for the old computer');
    Object.defineProperty(process, 'platform', { value: theirs === 'linux' ? 'darwin' : 'linux' });
    onTestFinished(() => void Object.defineProperty(process, 'platform', { value: theirs }));
    const asked: string[] = [];
    vi.stubGlobal('fetch', (url: string) => { asked.push(url); return Promise.reject(new TypeError('fetch failed')); });
    await expect(manager(dir).start()).rejects.toThrow('Couldn’t download cloudflared');
    expect(asked).toHaveLength(1);
  });

  it('says why without a network, or without room for cloudflared', async () => {
    vi.stubEnv('PATH', '');
    onTestFinished(() => void vi.unstubAllEnvs().unstubAllGlobals());
    const tunnel = manager(folder());
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('fetch failed')));
    await expect(tunnel.start()).rejects.toThrow('Check the desktop’s internet connection');
    const full = manager(folder(), () => Promise.reject(Object.assign(new Error('write'), { code: 'ENOSPC' })));
    await expect(full.start()).rejects.toThrow();
    expect(full.state().error).toContain('The disk of your desktop is full');
  });

  it('comes up by itself when the app started before the Wi-Fi', async () => {
    let online = false;
    let starts = 0;
    const starter: TunnelStarter = async () => {
      starts++;
      return { url: 'https://came-up-late.trycloudflare.com', stop: async () => {}, onExit: () => {} };
    };
    const tunnel = new TunnelManager({ localUrl: 'http://127.0.0.1:1', dataDir: folder(), onChange: () => {}, log: () => {}, starter, online: async () => online, askAgainMs: 5 });
    const starting = tunnel.start({ patient: true });
    await new Promise((done) => setTimeout(done, 50));
    expect(starts).toBe(0);
    expect(tunnel.state().status).toBe('starting');
    online = true;
    await starting;
    expect(tunnel.state()).toMatchObject({ status: 'running', url: 'https://came-up-late.trycloudflare.com' });

    // Unticked while it waits: it stays off.
    await tunnel.stop();
    online = false;
    const waiting = tunnel.start({ patient: true });
    await tunnel.stop();
    await waiting;
    expect(starts).toBe(1);
    expect(tunnel.state()).toEqual({ enabled: false, status: 'off', url: null });
  });

  it.skipIf(process.platform === 'win32')('doesn’t take the address in cloudflared’s error for the tunnel’s own', async () => {
    const dir = folder();
    writeFileSync(ownCloudflared(dir), `#!/bin/sh\necho 'failed to request quick Tunnel: Post "https://api.trycloudflare.com/tunnel": no such host' >&2\nexit 1\n`);
    chmodSync(ownCloudflared(dir), 0o755);
    const tunnel = manager(dir);
    await expect(tunnel.start()).rejects.toThrow('before the tunnel was ready');
    expect(tunnel.state()).toMatchObject({ status: 'error', url: null });
  });

  it('gives up on a tunnel that stops again each time it has started', async () => {
    let starts = 0;
    const tunnel = manager(folder(), async () => {
      starts++;
      return { url: 'https://short.trycloudflare.com', stop: async () => {}, onExit: (cb) => void setTimeout(cb, 1) };
    });
    await tunnel.start();
    await expect.poll(() => tunnel.state().status).toBe('error');
    expect(starts).toBe(4);
    // Unticked and ticked again, it gets its chances back.
    await tunnel.stop();
    await tunnel.start();
    await expect.poll(() => starts).toBe(8);
  });
});

it('gives phones the address the desktop has now, also after it joined another Wi-Fi', async () => {
  const at = (address: string) => {
    os.networkInterfaces = () => ({ wifi: [{ address, family: 'IPv4', internal: false, netmask: '255.255.255.0', mac: '', cidr: null }] });
    syncBuiltinESMExports();
  };
  const real = os.networkInterfaces;
  onTestFinished(() => {
    os.networkInterfaces = real;
    syncBuiltinESMExports();
  });
  at('192.168.1.20');
  const app = await instance({ host: '0.0.0.0' });
  const c = await client(app);
  const before = await c.request('pairing.info', {});
  expect(before.pairUrl).toContain('http://192.168.1.20:');
  at('10.0.0.7');
  const after = await c.request('pairing.info', {});
  expect(after).toMatchObject({ lanUrl: `http://10.0.0.7:${app.app.port}` });
  expect(after.pairUrl).toContain('http://10.0.0.7:');
  expect(after.qrSvg).not.toBe(before.qrSvg);
});

it('answers other requests while it reads a month of a thousand chess.com games', async () => {
  const batches: number[] = [];
  let turns = 0;
  const count = setInterval(() => turns++, 0);
  onTestFinished(() => clearInterval(count));
  const read = vi.fn((games: unknown[]): void => {
    batches.push(games.length);
  });
  await fetchGamesSince({ fetch: monthOf(1000) }, 'chesscom', 'Owner', 0, read);
  expect(batches).toEqual(Array(10).fill(100));
  expect(turns).toBeGreaterThan(20);

  // Stopped half way, it reads no further.
  const stop = new AbortController();
  read.mockClear();
  read.mockImplementationOnce(() => stop.abort());
  await expect(fetchGamesSince({ fetch: monthOf(1000), signal: stop.signal }, 'chesscom', 'Owner', 0, read)).rejects.toMatchObject({ code: 'cancelled' });
  expect(read).toHaveBeenCalledTimes(1);
});
