// Maia-3's guesses: its input and output, its parity with the original model, the
// model download, local-only predictions, and what the desktop reports.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_FEN } from '@chess-coach/shared/chess';
import { gamePositions, maiaChances } from '@chess-coach/shared/maia/maia';
import { MaiaNetwork } from '@chess-coach/shared/maia/network';
import { PACKED_NAME, packWeights, unpackWeights, weightsOfOnnx } from '@chess-coach/shared/maia/weights';
import { defaultDataDir } from '../src/paths.ts';
import { MAIA3_5M, ModelDownloader, type ModelAsset } from '../src/tempting-moves/download.ts';
import { FakeTemptingMoves } from '../src/tempting-moves/fake.ts';
import { MaiaTemptingMoves } from '../src/tempting-moves/maia.ts';
import type { TemptingMovesPort } from '../src/tempting-moves/port.ts';
import { TemptingMovesService } from '../src/tempting-moves/service.ts';
import { historyFromSans } from '../src/tempting-moves/ask.ts';
import { knownPlayerMaiaRating, maiaRating } from '../src/tempting-moves/rating.ts';
import { client, instance, rows } from './helpers.ts';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const tempDir = () => {
  const d = mkdtempSync(join(tmpdir(), 'chess-coach-models-'));
  dirs.push(d);
  return d;
};

// The 408 positions of the research's quick-move set, with the original Maia-3 5M's top three from
// Python. It runs when the model file is on this desktop: MAIA_MODEL, or the app's downloaded copy.
const modelPath = process.env.MAIA_MODEL ?? join(defaultDataDir(), 'models', `${MAIA3_5M.name}-${MAIA3_5M.sha256.slice(0, 8)}.onnx`);
describe.skipIf(!existsSync(modelPath))('Maia-3 parity with the original model', () => {
  it('gives the same top three, in the same order, as Python in all 408 positions', async () => {
    const fixture = JSON.parse(readFileSync(new URL('./fixtures/maia3-parity.json', import.meta.url), 'utf8')) as {
      positions: { id: string; moves: string; rating: number; opponentRating: number; top3: string }[];
    };
    const desktop = new MaiaNetwork(weightsOfOnnx(readFileSync(modelPath)));
    // What a phone keeps: the same weights in 8 bits.
    const phone = new MaiaNetwork(unpackWeights(packWeights(weightsOfOnnx(readFileSync(modelPath))).buffer));
    const different: string[] = [];
    const drift: number[] = [];
    for (const p of fixture.positions) {
      const question = { startFen: INITIAL_FEN, moves: p.moves ? p.moves.split(' ') : [], rating: p.rating, opponentRating: p.opponentRating };
      const chances = maiaChances(desktop, question);
      const top3 = [...chances.keys()].slice(0, 3).join(' ');
      if (top3 !== p.top3) different.push(`${p.id}: ${top3} instead of ${p.top3}`);
      const packed = maiaChances(phone, question);
      drift.push([...chances].reduce((sum, [uci, chance]) => sum + Math.abs(chance - packed.get(uci)!), 0) / 2);
    }
    // How much of the chances the phone's copy gives to other moves: half a percent, never over 3%.
    expect(drift.reduce((a, b) => a + b, 0) / drift.length).toBeLessThan(0.007);
    expect(Math.max(...drift)).toBeLessThan(0.03);
    const position = { startFen: INITIAL_FEN, moves: ['e2e4', 'e7e5'] };
    // The app knows only the Player's rating, and gives both sides that one.
    const { probabilities } = await new MaiaTemptingMoves(readFileSync(modelPath)).suggest({ ...position, rating: 800 });
    expect([...probabilities!.values()].reduce((sum, p) => sum + p, 0)).toBeCloseTo(1);
    expect(probabilities!.get('g1f3')).toBeCloseTo(0.465);
    expect(maiaChances(desktop, { ...position, rating: 1100, opponentRating: 800 }).get('g1f3')).toBeCloseTo(0.569);
    expect(fixture.positions).toHaveLength(408);
    expect(different).toEqual([]);
  }, 600_000);
});

it('names a phone’s copy after the model file it came from, so a new model replaces it', () => {
  expect(PACKED_NAME).toContain(MAIA3_5M.sha256.slice(0, 8));
});

/** A small file standing in for the model, and a server for it that honours Range requests. */
function fakeAsset(size = 1000): { asset: ModelAsset; data: Buffer } {
  const data = Buffer.from(Array.from({ length: size }, (_, i) => (i * 7) % 256));
  return { asset: { name: 'test-model', url: 'https://example.test/test-model.onnx', bytes: size, sha256: createHash('sha256').update(data).digest('hex') }, data };
}

interface ServerOptions {
  ignoreRange?: boolean;
  /** Stop the body after this many bytes, as a dropped connection does. */
  breakAfter?: number;
  status?: number;
  body?: Buffer;
}

function server(data: Buffer, options: ServerOptions = {}) {
  const requests: { range: string | null }[] = [];
  const fetchFn = (async (_url: string | URL | Request, init?: RequestInit) => {
    const range = new Headers(init?.headers).get('range');
    requests.push({ range });
    if (options.status) return new Response('nope', { status: options.status });
    const body = options.body ?? data;
    const start = range && !options.ignoreRange ? Number(/bytes=(\d+)-/.exec(range)![1]) : 0;
    const slice = body.subarray(start);
    let sent = false;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent) {
          // The second read: a dropped connection fails here, after the first part has arrived.
          if (options.breakAfter !== undefined) controller.error(new Error('the connection dropped'));
          else controller.close();
          return;
        }
        sent = true;
        controller.enqueue(new Uint8Array(options.breakAfter !== undefined ? slice.subarray(0, options.breakAfter) : slice));
      },
    });
    return start > 0
      ? new Response(stream, { status: 206, headers: { 'content-range': `bytes ${start}-${body.length - 1}/${body.length}` } })
      : new Response(stream, { status: 200 });
  }) as typeof fetch;
  return { fetch: fetchFn, requests };
}

describe('the model download', () => {
  it('contains failures opening and locking the model folder, and can try again after repair', async () => {
    const { asset, data } = fakeAsset();
    const root = tempDir();
    const dir = join(root, 'models');
    // Works on Windows and for root too, unlike chmod.
    writeFileSync(dir, 'not a directory');
    const d = new ModelDownloader({ dir, asset, fetch: server(data).fetch, retryDelaysMs: [] });
    await d.attempt();
    expect(d.state().model).toBe('failed');
    rmSync(dir);
    await d.attempt();
    expect(d.state().model).toBe('ready');
    await d.stop();
  });

  it('contains errors during lock cleanup', async () => {
    const { asset, data } = fakeAsset();
    const dir = tempDir();
    const d = new ModelDownloader({
      dir, asset, retryDelaysMs: [],
      fetch: async () => {
        const lock = join(dir, `${asset.name}.lock`);
        rmSync(lock);
        mkdirSync(lock);
        return new Response(new Uint8Array(data));
      },
    });
    await d.attempt();
    expect(d.state().model).toBe('failed');
    await d.stop();
  });

  it('downloads, checks the SHA-256 and only then gives the file its final name', async () => {
    const { asset, data } = fakeAsset();
    const dir = tempDir();
    const srv = server(data);
    const d = new ModelDownloader({ dir, asset, fetch: srv.fetch, retryDelaysMs: [] });
    expect(d.state().model).toBe('missing');
    await d.attempt();
    expect(d.state()).toMatchObject({ model: 'ready' });
    expect(readFileSync(d.path)).toEqual(data);
    expect(d.path).toBe(join(dir, `test-model-${asset.sha256.slice(0, 8)}.onnx`));
    expect(existsSync(`${d.path}.part`)).toBe(false);
    expect(existsSync(join(dir, 'test-model.lock'))).toBe(false);
  });

  it('resumes an interrupted download with a Range request', async () => {
    const { asset, data } = fakeAsset();
    const dir = tempDir();
    const d = new ModelDownloader({ dir, asset, fetch: server(data, { breakAfter: 400 }).fetch, retryDelaysMs: [] });
    await d.attempt();
    expect(d.state()).toMatchObject({ model: 'failed', detail: expect.stringContaining('the connection dropped') });
    expect(statSync(`${d.path}.part`).size).toBe(400);
    expect(existsSync(d.path)).toBe(false);

    const srv = server(data);
    const again = new ModelDownloader({ dir, asset, fetch: srv.fetch, retryDelaysMs: [] });
    await again.attempt();
    expect(srv.requests).toEqual([{ range: 'bytes=400-' }]);
    expect(again.state().model).toBe('ready');
    expect(readFileSync(again.path)).toEqual(data);
  });

  it('starts again from zero when the server ignores the range', async () => {
    const { asset, data } = fakeAsset();
    const dir = tempDir();
    writeFileSync(join(dir, `test-model-${asset.sha256.slice(0, 8)}.onnx.part`), data.subarray(0, 300));
    const d = new ModelDownloader({ dir, asset, fetch: server(data, { ignoreRange: true }).fetch, retryDelaysMs: [] });
    await d.attempt();
    expect(d.state().model).toBe('ready');
    expect(readFileSync(d.path)).toEqual(data);
  });

  it('throws away a file that fails its checksum, and never loads it', async () => {
    const { asset, data } = fakeAsset();
    const bad = Buffer.from(data);
    bad[500] = bad[500]! ^ 0xff;
    const dir = tempDir();
    const d = new ModelDownloader({ dir, asset, fetch: server(data, { body: bad }).fetch, retryDelaysMs: [] });
    await d.attempt();
    expect(d.state()).toMatchObject({ model: 'failed', detail: expect.stringContaining('checksum') });
    expect(d.state().detail).toContain('next time the app starts');
    expect(existsSync(d.path)).toBe(false);
    expect(existsSync(`${d.path}.part`)).toBe(false);
  });

  it('says when it will try again after a failure', async () => {
    const { asset, data } = fakeAsset();
    const d = new ModelDownloader({ dir: tempDir(), asset, fetch: server(data, { status: 404 }).fetch, retryDelaysMs: [60_000] });
    await d.attempt();
    expect(d.state()).toEqual({ model: 'failed', detail: 'the server answered 404; trying again in 1 minute' });
    await d.stop();
  });

  it('leaves the download to another running copy of the app, and takes over a lock left behind', async () => {
    const { asset, data } = fakeAsset();
    const dir = tempDir();
    // The parent process stands in for another copy of the app that is still running.
    writeFileSync(join(dir, 'test-model.lock'), String(process.ppid));
    const srv = server(data);
    const d = new ModelDownloader({ dir, asset, fetch: srv.fetch, retryDelaysMs: [60_000] });
    await d.attempt();
    expect(srv.requests).toHaveLength(0);
    expect(d.state()).toMatchObject({ model: 'downloading', detail: expect.stringContaining('another copy') });
    await d.stop();

    // A lock whose process has gone is taken over.
    writeFileSync(join(dir, 'test-model.lock'), '999999999');
    const next = new ModelDownloader({ dir, asset, fetch: srv.fetch, retryDelaysMs: [] });
    await next.attempt();
    expect(next.state().model).toBe('ready');
  });

  it('trusts a file from an earlier run only after checking it again', async () => {
    const { asset, data } = fakeAsset();
    const dir = tempDir();
    const good = new ModelDownloader({ dir, asset, fetch: server(data).fetch, retryDelaysMs: [] });
    await good.attempt();

    const srv = server(data);
    const later = new ModelDownloader({ dir, asset, fetch: srv.fetch });
    later.start();
    expect(later.state().model).toBe('ready');
    expect(srv.requests).toHaveLength(0);
    await later.stop();

    writeFileSync(later.path, 'damaged');
    const damaged = new ModelDownloader({ dir, asset, fetch: srv.fetch });
    damaged.start();
    expect(damaged.state().model).toBe('missing');
    expect(existsSync(damaged.path)).toBe(false);
    // Downloaded again at once.
    await vi.waitFor(() => expect(damaged.state().model).toBe('ready'));
    await damaged.stop();
  });
});

/** A side that answers fixed moves, or fails, and counts its calls. */
function side(name: TemptingMovesPort['name'], answer: string[] | Error) {
  const s = {
    name,
    calls: 0,
    async suggest() {
      s.calls++;
      if (answer instanceof Error) throw answer;
      return { moves: answer };
    },
  };
  return s;
}

describe('where the guesses come from', () => {
  const req = { startFen: INITIAL_FEN, moves: [] };

  async function readyDownloader() {
    const { asset, data } = fakeAsset();
    const d = new ModelDownloader({ dir: tempDir(), asset, fetch: server(data).fetch, retryDelaysMs: [] });
    await d.attempt();
    return d;
  }

  it('skips predictions until the model is downloaded, then uses Maia-3 with no restart', async () => {
    const { asset, data } = fakeAsset();
    const downloader = new ModelDownloader({ dir: tempDir(), asset, fetch: server(data).fetch, retryDelaysMs: [] });
    const maia = side('maia', ['e2e4']);
    const service = new TemptingMovesService({ local: { downloader, load: async () => maia } });
    expect(await service.shares(req)).toEqual([]);
    expect(service.status()).toMatchObject({ source: 'off', model: 'missing' });

    await downloader.attempt();
    expect(await service.shares(req)).toMatchObject([{ uci: 'e2e4' }]);
    expect(service.status()).toMatchObject({ source: 'maia', model: 'ready' });
  });

  it('switches off a failed local model without delegating prediction', async () => {
    const maia = side('maia', new Error('the runtime crashed'));
    const service = new TemptingMovesService({ local: { downloader: await readyDownloader(), load: async () => maia } });
    expect(await service.shares(req)).toEqual([]);
    expect(await service.shares(req)).toEqual([]);
    expect(maia.calls).toBe(1);
    expect(service.status()).toMatchObject({ source: 'off', model: 'failed' });
  });

  it('can skip a cold start when choosing a practice turn and reuse an already loaded model', async () => {
    const maia = side('maia', ['e2e4']);
    let loads = 0;
    const service = new TemptingMovesService({
      local: { downloader: await readyDownloader(), load: async () => { loads++; return maia; } },
    });
    expect(await service.suggestMaia(req, { skipColdStart: true })).toBeUndefined();
    expect(loads).toBe(0);
    await service.shares(req);
    expect(await service.suggestMaia(req, { skipColdStart: true })).toMatchObject({ moves: ['e2e4'] });
    expect(loads).toBe(1);
    expect(maia.calls).toBe(2);
  });

  it('never starts a remote guess for practice, even if Maia fails on that request', async () => {
    const maia = side('maia', new Error('the runtime crashed'));
    const service = new TemptingMovesService({ local: { downloader: await readyDownloader(), load: async () => maia } });
    expect(await service.suggestMaia(req)).toBeUndefined();
    expect(await service.suggestMaia(req)).toBeUndefined();
    expect(maia.calls).toBe(1);
  });

  it('disables predictions when the model file fails to load', async () => {
    const service = new TemptingMovesService({
      local: { downloader: await readyDownloader(), load: () => Promise.reject(new Error('not a model')) },
    });
    expect(await service.shares(req)).toEqual([]);
    expect(service.status().model).toBe('failed');
  });

  it('gives no moves rather than an error when an injected test model fails', async () => {
    const lines: string[] = [];
    const service = new TemptingMovesService({ model: side('fake', new Error('model failed')), log: (l) => lines.push(l) });
    expect(await service.shares(req)).toEqual([]);
    expect(lines.join('\n')).toContain('model failed');
  });

  it('uses the fixed fake in verify mode, with no model and no network', async () => {
    const service = TemptingMovesService.fake();
    expect(service.status()).toEqual({ source: 'fake', model: 'off', detail: 'verify mode uses fixed moves' });
    expect(await service.shares({ startFen: INITIAL_FEN, moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6'] })).toMatchObject([{ uci: 'h5e5' }, { uci: 'h5f7' }, { uci: 'h5h7' }]);
  });
});

describe('the fixed fake', () => {
  it('gives the same moves for the same position: captures, then checks, and nothing quiet', async () => {
    const fake = new FakeTemptingMoves();
    expect((await fake.suggest({ startFen: INITIAL_FEN, moves: [] })).moves).toEqual([]);
    // After 1. e4 e5 2. Qh5 Nc6, Qxe5+ and Qxf7+ take a pawn with check; Qxh7 takes one too.
    expect((await fake.suggest({ startFen: INITIAL_FEN, moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6'] })).moves).toEqual(['h5e5', 'h5f7', 'h5h7']);
    // After 1. e4 d5, exd5 is the only capture.
    expect((await fake.suggest({ startFen: INITIAL_FEN, moves: ['e2e4', 'd7d5'], count: 1 })).moves).toEqual(['e4d5']);
  });
});

describe('what the desktop reports', () => {
  it('says where the guesses come from in hello, which coachctl doctor shows', async () => {
    const app = await instance();
    const hello = await (await client(app)).request('hello', { client: 'test' });
    expect(hello.temptingMoves).toEqual({ source: 'fake', model: 'off', detail: 'verify mode uses fixed moves' });
  });
});

// ---------- Part B: what Maia-3 is asked ----------

describe('the rating Maia-3 is given', () => {
  it('is the rapid rating before the blitz one, converted only from the pools that convert soundly, and 1500 otherwise', () => {
    // Somebody with an old blitz rating is read by the rapid one.
    expect(maiaRating({ rating: 1078, site: 'lichess', pool: 'rapid', blitz: 536 })).toBe(1078);
    expect(maiaRating({ rating: 1500, site: 'chesscom', pool: 'chess_rapid', blitz: 400 })).toBe(1620);
    // No rapid: Lichess blitz as it is, chess.com blitz by the ChessGoals blitz table, whatever the Profile shows.
    expect(maiaRating({ rating: 1600, site: 'lichess', pool: 'blitz', blitz: 1600 })).toBe(1600);
    expect(maiaRating({ rating: 1900, site: 'lichess', pool: 'classical', blitz: 1600 })).toBe(1600);
    expect(maiaRating({ rating: 1390, site: 'chesscom', pool: 'chess_blitz', blitz: 1390 })).toBe(1681);
    expect(maiaRating({ rating: 1200, site: 'chesscom', pool: 'chess_daily', blitz: 1390 })).toBe(1681);
    // Lichess rapid as it is, chess.com rapid by the ChessGoals rapid table.
    expect(maiaRating({ rating: 1432, site: 'lichess', pool: 'rapid' })).toBe(1432);
    expect(maiaRating({ rating: 1500, site: 'chesscom', pool: 'chess_rapid' })).toBe(1620);
    expect(maiaRating({ rating: 1000, site: 'chesscom', pool: 'chess_rapid' })).toBe(1229);
    expect(maiaRating({ rating: 600, site: 'chesscom', pool: 'chess_rapid' })).toBe(875);
    expect(maiaRating({ rating: 2500, site: 'chesscom', pool: 'chess_rapid' })).toBe(2815);
    // Under 400 there, measured on those players' own moves: both pools lead the same people to about the same level.
    expect([100, 200, 300, 400].map((rating) => maiaRating({ rating, site: 'chesscom', pool: 'chess_rapid' }))).toEqual([530, 607, 660, 675]);
    expect([100, 200, 300, 400].map((rating) => maiaRating({ rating, site: 'chesscom', pool: 'chess_blitz' }))).toEqual([590, 683, 770, 930]);
    // Pools with no sound conversion, and a rating linked before its pool was recorded: 1500.
    expect(maiaRating({ rating: 1900, site: 'lichess', pool: 'classical' })).toBeUndefined();
    expect(maiaRating({ rating: 1900, site: 'lichess', pool: 'correspondence' })).toBeUndefined();
    expect(maiaRating({ rating: 1300, site: 'chesscom', pool: 'chess_daily' })).toBeUndefined();
    expect(maiaRating({ rating: 1300, site: 'chesscom', pool: 'chess_bullet' })).toBeUndefined();
    expect(maiaRating({ rating: 1700, site: 'lichess', pool: null })).toBeUndefined();
    expect(maiaRating({ rating: null })).toBeUndefined();
  });

  it('records the pool and the blitz rating when the Player links an account', async () => {
    const app = await instance();
    const c = await client(app);
    // The recorded Lichess player has played rapid, not blitz; the chess.com one has both.
    await c.request('profile.update', { rating: { site: 'lichess', username: 'CoachVerify' } });
    expect(rows(app, 'SELECT pool, blitz FROM rating_pools')).toEqual([{ pool: 'rapid', blitz: null }]);
    expect(knownPlayerMaiaRating(app.app.db)).toBe(1612);
    const profile = await c.request('profile.update', { rating: { site: 'chesscom', username: 'coachverify' } });
    expect(profile.rating).toBe(1488);
    expect(rows(app, 'SELECT pool, blitz FROM rating_pools')).toEqual([{ pool: 'chess_rapid', blitz: 1390 }]);
    expect(knownPlayerMaiaRating(app.app.db)).toBe(1610);
    await c.request('profile.update', { rating: null });
    expect(knownPlayerMaiaRating(app.app.db)).toBeUndefined();
  });
});

describe("the game Maia-3 reads, from a client's moves", () => {
  it('is the game from its start when the moves lead to the position, and the position alone otherwise', () => {
    const fen = gamePositions(INITIAL_FEN, ['e2e4', 'e7e5']).at(-1)!;
    expect(historyFromSans(fen, ['e4', 'e5'])).toEqual({ startFen: INITIAL_FEN, moves: ['e2e4', 'e7e5'] });
    // A position set up by hand, or moves that lead elsewhere, or that aren't moves at all.
    expect(historyFromSans(fen, [])).toEqual({ startFen: fen, moves: [] });
    expect(historyFromSans(fen, ['d4', 'd5'])).toEqual({ startFen: fen, moves: [] });
    expect(historyFromSans(fen, ['e4', 42])).toEqual({ startFen: fen, moves: [] });
  });
});

const QH5 = { job: 'why' as const, fen: gamePositions(INITIAL_FEN, ['e2e4', 'e7e5', 'd1h5', 'b8c6']).at(-1)!, recentMoves: ['e4', 'e5', 'Qh5', 'Nc6'], playerSide: 'white' as const };

describe('a Why Question while Maia-3 is away', () => {
  it.each(['missing', 'corrupt'])('keeps the Coach working when a previously verified model becomes %s, then recovers locally', async (failure) => {
    const { asset, data } = fakeAsset();
    const downloader = new ModelDownloader({ dir: tempDir(), asset, fetch: server(data).fetch, retryDelaysMs: [] });
    await downloader.attempt();
    const maia = side('maia', ['h5f7']);
    const service = new TemptingMovesService({ local: { downloader, load: async () => maia } });
    const app = await instance({ temptingMoves: service });
    const c = await client(app);
    await c.request('settings.update', { coachProvider: 'opencode' });
    if (failure === 'missing') rmSync(downloader.path);
    else writeFileSync(downloader.path, Buffer.alloc(data.length));
    for (const job of ['why', 'review-moment'] as const) {
      const reply = await c.request('coach.ask', { ...QH5, job });
      expect(reply.text.length).toBeGreaterThan(0);
      expect((await c.request('hello', { client: 'test' })).temptingMoves).toMatchObject({ model: 'failed', source: 'off' });
    }
    expect(maia.calls).toBe(0);
    writeFileSync(downloader.path, data);
    expect(await c.request('tempting.retry', {})).toMatchObject({ model: 'ready', source: 'maia' });
    await c.request('coach.ask', QH5);
    // For the reply the app looks at first.
    expect(maia.calls).toBe(1);
  });
});
