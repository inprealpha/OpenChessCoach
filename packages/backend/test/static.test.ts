// Serving the built web app: client-side routes fall back to index.html, but a missing file never
// does. A tab left open across an update asks for the previous build's chunks; a 200 with the
// HTML, cached as immutable, would break that tab and stay in caches for a year.
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, get, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serveStatic } from '../src/static.ts';

let server: Server;
let url = '';
let changing = '';
const ENGINE = Buffer.from('engine '.repeat(5000));
/** Barely shrinks, like the Engine. */
const LARGE = randomBytes(4 * 1024 * 1024);

/** What goes over the network, before a browser unpacks it. */
async function raw(path: string, headers: Record<string, string>): Promise<{ res: IncomingMessage; body: Buffer }> {
  const res = await new Promise<IncomingMessage>((done, fail) => get(`${url}${path}`, { headers }, done).on('error', fail));
  const parts: Buffer[] = [];
  for await (const part of res) parts.push(part as Buffer);
  return { res, body: Buffer.concat(parts) };
}

beforeAll(async () => {
  const root = mkdtempSync(join(tmpdir(), 'web-root-'));
  mkdirSync(join(root, 'assets'));
  writeFileSync(join(root, 'index.html'), '<!doctype html><title>OpenChessCoach</title>');
  writeFileSync(join(root, 'assets', 'index-NEWHASH.js'), 'export {};');
  writeFileSync(join(root, 'sw.js'), '// the service worker');
  writeFileSync(join(root, 'engine.wasm'), ENGINE);
  writeFileSync(join(root, 'large.wasm'), LARGE);
  writeFileSync(join(root, 'pieces.webp'), ENGINE);
  changing = join(root, 'changing.txt');
  if (process.platform === 'linux') symlinkSync('/proc/self/mem', join(root, 'assets', 'unreadable.js'));
  server = createServer((req, res) => serveStatic(root, req, res));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((done) => server.close(() => done())));

describe('the web app’s files', () => {
  it('serves a built asset as immutable', async () => {
    const res = await fetch(`${url}/assets/index-NEWHASH.js`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
  });

  it('answers a missing asset, such as the previous build’s Lesson chunk, with a 404 nobody caches', async () => {
    const res = await fetch(`${url}/assets/italian-game-OLDHASH.js`);
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).not.toContain('text/html');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('answers any other missing file with a 404 too', async () => {
    const res = await fetch(`${url}/pieces/wQ-old.svg`);
    expect(res.status).toBe(404);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('serves index.html for the app’s own pages, never cached as immutable', async () => {
    for (const path of ['/', '/index.html', '/settings']) {
      const res = await fetch(`${url}${path}`);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
      expect(res.headers.get('cache-control')).toBe('no-cache');
      expect(await res.text()).toContain('<title>OpenChessCoach</title>');
    }
  });

  it('serves the service worker uncached, so an update reaches the device', async () => {
    const res = await fetch(`${url}/sw.js`);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-cache');
  });

  it('refuses a path outside the web app', async () => {
    const res = await fetch(`${url}/..%2f..%2fetc%2fpasswd`);
    expect(res.status).toBe(403);
  });

  it('answers a malformed percent-encoded path with 400 instead of 500', async () => {
    const res = await fetch(`${url}/%E0%A4%A`);
    expect(res.status).toBe(400);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  // /proc/self/mem looks like a file and fails on the first read, as a file on a failing disk would.
  it.skipIf(process.platform !== 'linux')('drops the connection when a file can’t be read, and keeps serving', async () => {
    await expect(fetch(`${url}/assets/unreadable.js`).then((res) => res.text())).rejects.toThrow();
    expect((await fetch(`${url}/assets/index-NEWHASH.js`)).status).toBe(200);
  });

  it('answers HEAD requests with headers only', async () => {
    const res = await fetch(`${url}/assets/index-NEWHASH.js`, { method: 'HEAD' });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    expect(await res.text()).toBe('');
  });

  it('compresses what shrinks, only for a browser that can unpack it', async () => {
    const zipped = await raw('/engine.wasm', { 'accept-encoding': 'gzip, deflate, br' });
    expect(zipped.res.headers['content-encoding']).toBe('gzip');
    expect(zipped.res.headers['content-type']).toBe('application/wasm');
    expect(zipped.res.headers.vary).toBe('accept-encoding');
    expect(Number(zipped.res.headers['content-length'])).toBe(zipped.body.length);
    expect(zipped.body.length).toBeLessThan(ENGINE.length / 10);
    expect(gunzipSync(zipped.body).equals(ENGINE)).toBe(true);

    for (const accepted of ['', 'br', 'gzip;q=0, br']) {
      const plain = await raw('/engine.wasm', { 'accept-encoding': accepted });
      expect(plain.res.headers['content-encoding']).toBeUndefined();
      expect(plain.body.equals(ENGINE)).toBe(true);
    }
    // A picture is compressed already.
    const picture = await raw('/pieces.webp', { 'accept-encoding': 'gzip' });
    expect(picture.res.headers['content-encoding']).toBeUndefined();
    expect(picture.res.headers['content-type']).toBe('image/webp');
  });

  it('has the Engine ready in a few turns of a busy desktop, not hundreds', async () => {
    // Ten milliseconds of other work between any two turns, as while the desktop looks through games.
    let turns = 0;
    let busy = true;
    const work = () => {
      turns++;
      const until = performance.now() + 10;
      while (performance.now() < until);
      if (busy) setImmediate(work);
    };
    setImmediate(work);
    const { body, res } = await raw('/large.wasm', { 'accept-encoding': 'gzip' });
    busy = false;
    expect(res.headers['content-encoding']).toBe('gzip');
    expect(gunzipSync(body).length).toBe(LARGE.length);
    // In Node's pieces of 16 KB this file alone took 250 turns.
    expect(turns).toBeLessThan(100);
  });

  it('sends a file again only once it has changed', async () => {
    writeFileSync(changing, 'one');
    const etag = (await raw('/changing.txt', {})).res.headers.etag!;
    const again = await raw('/changing.txt', { 'if-none-match': etag });
    expect(again.res.statusCode).toBe(304);
    expect(again.body.length).toBe(0);
    writeFileSync(changing, 'three');
    const changed = await raw('/changing.txt', { 'if-none-match': etag });
    expect(changed.res.statusCode).toBe(200);
    expect(changed.body.toString()).toBe('three');
  });
});
