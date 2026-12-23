// The Engine's download: a slow one is waited for, one that has stopped isn't. On a slow phone
// connection the 7 MB take a minute or more, and the app used to give up after 20 seconds.
import { createHash } from 'node:crypto';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('virtual:engine-files', () => {
  const hash = createHash('sha256').update('engine').digest('hex');
  return { ENGINE_CACHE: 'chess-coach-engine-test', ENGINE_FILES: { 'stockfish-18-lite.js': hash, 'stockfish-18-lite.wasm': hash } };
});
const { download, engineCode, keepEngine } = await import('../src/lib/engine/engine-files.ts');

const STALLED = 400;
const PIECE = Buffer.alloc(1000, 7);
let server: Server | undefined;

async function serve(answer: (res: ServerResponse) => void): Promise<string> {
  server = createServer((_req, res) => answer(res));
  await new Promise<void>((done) => server!.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/engine.wasm`;
}

afterEach(() => {
  vi.unstubAllGlobals();
  server?.closeAllConnections();
  server?.close();
});

describe('downloading the Engine', () => {
  it('waits for a download that takes far longer than the limit, as long as bytes arrive', async () => {
    const url = await serve((res) => {
      res.writeHead(200, { 'content-type': 'application/wasm' });
      let sent = 0;
      const timer = setInterval(() => {
        res.write(PIECE);
        if (++sent === 15) {
          clearInterval(timer);
          res.end();
        }
      }, 100);
    });
    const start = performance.now();
    const file = await download(url, STALLED);
    expect(performance.now() - start).toBeGreaterThan(3 * STALLED);
    expect(file.size).toBe(15 * PIECE.length);
    expect(file.type).toBe('application/wasm');
  });

  it('gives up on a download that stops halfway', async () => {
    const url = await serve((res) => {
      res.writeHead(200, { 'content-type': 'application/wasm', 'content-length': 15 * PIECE.length });
      res.write(PIECE);
    });
    const start = performance.now();
    await expect(download(url, STALLED)).rejects.toThrow();
    expect(performance.now() - start).toBeLessThan(5 * STALLED);
  });

  it('gives up on a desktop that never answers', async () => {
    await expect(download(await serve(() => undefined), STALLED)).rejects.toThrow();
  });

  it('takes an error page for a failure, not for the Engine', async () => {
    const url = await serve((res) => res.writeHead(502, { 'content-type': 'text/html' }).end('<h1>Bad gateway</h1>'));
    await expect(download(url, STALLED)).rejects.toThrow('502');
  });

  it('downloads once for everyone who asks meanwhile, and again after a failure', async () => {
    const answers = [new Response('gone', { status: 503 }), new Response('engine'), new Response('again')];
    const asked = vi.fn(() => Promise.resolve(answers.shift()!));
    vi.stubGlobal('fetch', asked);
    await expect(engineCode('stockfish-18-lite')).rejects.toThrow('503');
    const [a, b] = await Promise.all([engineCode('stockfish-18-lite'), engineCode('stockfish-18-lite')]);
    expect(await a.text()).toBe('engine');
    expect(b).toBe(a);
    expect(asked).toHaveBeenCalledTimes(2);
  });

  it('doesn’t download again for a first move that comes while the file is being kept', async () => {
    const asked = vi.fn(() => Promise.resolve(new Response('engine')));
    vi.stubGlobal('fetch', asked);
    // A slow phone: writing the Engine down takes a while, and until then this device has no copy.
    let written: () => void = () => undefined;
    const writing = new Promise<void>((done) => (written = done));
    const put = vi.fn((name: string) => (name.endsWith('.wasm') ? writing : Promise.resolve()));
    const none = () => Promise.resolve(undefined);
    vi.stubGlobal('caches', { match: none, open: () => Promise.resolve({ match: none, put }) });
    const keeping = keepEngine('stockfish-18-lite');
    await vi.waitFor(() => expect(put).toHaveBeenCalledTimes(2));
    expect(await (await engineCode('stockfish-18-lite')).text()).toBe('engine');
    written();
    expect(await keeping).toBe(true);
    expect(asked).toHaveBeenCalledTimes(2);
  });

  it('doesn’t download the Engine again when a first move got it while the script was being kept', async () => {
    const asked = vi.fn((_url: string) => Promise.resolve(new Response('engine')));
    vi.stubGlobal('fetch', asked);
    let written: () => void = () => undefined;
    const writing = new Promise<void>((done) => (written = done));
    const put = vi.fn((name: string) => (name.endsWith('.js') ? writing : Promise.resolve()));
    const none = () => Promise.resolve(undefined);
    vi.stubGlobal('caches', { match: none, open: () => Promise.resolve({ match: none, put }) });
    const keeping = keepEngine('stockfish-18-lite');
    await vi.waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    expect(await (await engineCode('stockfish-18-lite')).text()).toBe('engine');
    written();
    expect(await keeping).toBe(true);
    expect(asked.mock.calls.filter(([url]) => url.endsWith('.wasm'))).toHaveLength(1);
  });
});
