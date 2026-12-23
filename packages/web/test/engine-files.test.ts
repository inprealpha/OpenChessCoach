// The Engine's download: a slow one is waited for, one that has stopped isn't. On a slow phone
// connection the 7 MB take a minute or more, and the app used to give up after 20 seconds.
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('virtual:engine-files', () => ({ ENGINE_CACHE: 'chess-coach-engine-test', ENGINE_FILES: {} }));
const { download, engineCode } = await import('../src/lib/engine/engine-files.ts');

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
});
