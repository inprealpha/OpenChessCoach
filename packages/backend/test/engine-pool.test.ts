// The desktop's Engines side by side. Verify mode and most tests use the one in-process Engine.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_FEN, playLine } from '@chess-coach/shared/chess';
import { EngineCancelled, type Waiting } from '@chess-coach/shared/engine';
import { createNodeEngine } from '../src/engine/node-engine.ts';
import { EnginePool } from '../src/engine/pool.ts';
import { EngineService } from '../src/engine/service.ts';

const AT = { depth: 8, multiPv: 3 };
const MOVES = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'f3g5', 'd7d5', 'e4d5', 'f6d5', 'g5f7'];
const FENS = [INITIAL_FEN, ...playLine(INITIAL_FEN, MOVES).map((m) => m.fenAfter)];

let pool: EnginePool | undefined;
afterEach(() => pool?.dispose());

/** The process ids of the pool's Engines. */
const pids = (p: EnginePool) => {
  const { idle, searching, starting } = p as unknown as { idle: { pid: number }[]; searching: Map<{ pid: number }, unknown>; starting: Set<{ pid: number }> };
  return [...idle, ...searching.keys(), ...starting].map((w) => w.pid);
};
const searching = (p: EnginePool) => [...(p as unknown as { searching: Map<{ pid: number }, unknown> }).searching.keys()].map((w) => w.pid);
const alive = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

describe('the pool of Engines', () => {
  it('gives each position the evaluation the one Engine gives it, and grades a game the same', async () => {
    pool = await EnginePool.start(3);
    const one = await createNodeEngine(1);
    const together = await Promise.all(FENS.map((fen) => pool!.analyse(fen, AT)));
    for (const [i, fen] of FENS.entries()) expect(together[i]).toEqual(await one.analyse(fen, AT));

    const progress: number[] = [];
    const graded = await new EngineService(async () => pool!, AT).gradeGame(MOVES, undefined, (done) => progress.push(done));
    expect(graded).toEqual(await new EngineService(() => createNodeEngine(1), AT).gradeGame(MOVES));
    expect(progress).toEqual(FENS.map((_, i) => i + 1));
  });

  it('starts more Engines with the work, only some of them for the background, and ends them after a rest', async () => {
    pool = await EnginePool.start(3, 2, 50);
    const [first] = pids(pool);
    expect(pids(pool)).toHaveLength(1);
    const games = Promise.all(FENS.map((fen) => pool!.analyse(fen, { ...AT, waiting: 'nobody' })));
    expect(pids(pool)).toHaveLength(2);
    const player = pool.analyse(INITIAL_FEN, AT);
    expect(pids(pool)).toHaveLength(3);
    await Promise.all([games, player]);
    await vi.waitFor(() => expect(pids(pool!)).toEqual([]));
    await vi.waitFor(() => expect(alive(first!)).toBe(false));
    // The next search starts one again.
    expect((await pool.analyse(INITIAL_FEN, AT)).depth).toBe(8);
  });

  it('leaves half of the processor alone while nobody waits, on a laptop whose two cores count as four', async () => {
    pool = await EnginePool.forDesktop(4);
    const games = Promise.all(FENS.map((fen) => pool!.analyse(fen, { ...AT, waiting: 'nobody' })));
    expect(pids(pool)).toHaveLength(1);
    // A Review the Player asks for gets them all.
    const review = Promise.all(FENS.map((fen) => pool!.analyse(fen, { ...AT, waiting: 'review' })));
    expect(pids(pool)).toHaveLength(4);
    await Promise.all([games, review]);
  });

  it('searches first what the Player waits for, then the Review, then what nobody waits for', async () => {
    pool = await EnginePool.start(2, 1);
    const order: string[] = [];
    const ask = (waiting: Waiting, fen: string) => pool!.analyse(fen, { ...AT, waiting }).then(() => order.push(waiting));
    // The background has one Engine here, busy with a search that doesn't end by itself.
    const abort = new AbortController();
    const scan = pool.analyse(INITIAL_FEN, { depth: 60, multiPv: 5, waiting: 'nobody', signal: abort.signal }).catch(() => undefined);
    const later = [ask('nobody', FENS[1]!), ask('review', FENS[2]!)];
    // The others don't wait for it, and the Player's go first though they were asked last.
    await Promise.all([later[1], ...FENS.slice(3, 6).map((fen) => ask('player', fen))]);
    expect(order).toEqual(['player', 'player', 'player', 'review']);
    abort.abort();
    await Promise.all([scan, ...later]);
    expect(order.at(-1)).toBe('nobody');
  });

  it('gives what it has for a position that would take minutes', async () => {
    pool = await EnginePool.start(1);
    const { depth, lines } = await pool.analyse(INITIAL_FEN, { depth: 60, multiPv: 1 });
    expect(depth).toBeLessThan(60);
    expect(lines).toHaveLength(1);
  });

  it('keeps an Engine that is done for the next position of the same Review', async () => {
    pool = await EnginePool.start(1);
    const order: string[] = [];
    const ask = async (waiting: Waiting, fen: string) => {
      await pool!.analyse(fen, { ...AT, waiting });
      order.push(waiting);
    };
    const review = (async () => { for (const fen of FENS.slice(0, 4)) await ask('review', fen); })();
    await Promise.all([review, ask('nobody', FENS[5]!)]);
    expect(order).toEqual(['review', 'review', 'review', 'review', 'nobody']);
  });

  it('searches a position sooner once somebody waits for it', async () => {
    pool = await EnginePool.start(1);
    const order: number[] = [];
    const jobs = FENS.slice(0, 5).map((fen, i) => pool!.analyse(fen, { ...AT, waiting: 'nobody' }).then(() => order.push(i)));
    pool.hurry(FENS[4]!, AT.multiPv, 'review');
    await Promise.all(jobs);
    expect(order).toEqual([0, 4, 1, 2, 3]);
  });

  it('cancels a search, waiting or running, and goes on with the next', async () => {
    pool = await EnginePool.start(1);
    const abort = new AbortController();
    const running = pool.analyse(INITIAL_FEN, { depth: 60, multiPv: 5, signal: abort.signal });
    const waiting = pool.analyse(FENS[1]!, { depth: 60, multiPv: 5, signal: abort.signal });
    const next = pool.analyse(FENS[2]!, AT);
    setTimeout(() => abort.abort(), 50);
    await expect(running).rejects.toBeInstanceOf(EngineCancelled);
    await expect(waiting).rejects.toBeInstanceOf(EngineCancelled);
    expect((await next).fen).toBe(FENS[2]);
  });

  it('grades a whole game though an Engine breaks off, and gives up on a position that ends two', async () => {
    pool = await EnginePool.start(2);
    let killed = 0;
    const graded = new EngineService(async () => pool!, AT).gradeGame(MOVES, undefined, (done) => {
      if (done !== 2) return;
      killed = pids(pool!).at(-1)!;
      process.kill(killed, 'SIGKILL');
    });
    expect(await graded).toEqual(await new EngineService(() => createNodeEngine(1), AT).gradeGame(MOVES));
    expect(killed).toBeGreaterThan(0);
    pool.dispose();

    pool = await EnginePool.start(1);
    const lost = pool.analyse(INITIAL_FEN, { depth: 60, multiPv: 5 });
    const next = pool.analyse(FENS[1]!, AT);
    const given = expect(lost).rejects.toThrow('The Engine stopped');
    const first = pids(pool)[0]!;
    process.kill(first, 'SIGKILL');
    // The second try goes before what was asked later. It waits for a new Engine, which takes over a second on a busy machine.
    await vi.waitFor(() => expect(searching(pool!)).toEqual([expect.not.toBeOneOf([first])]), 30_000);
    process.kill(searching(pool)[0]!, 'SIGKILL');
    await given;
    expect((await next).fen).toBe(FENS[1]);

    // The same for one that ends while it waits for work.
    const waiting = pids(pool)[0]!;
    process.kill(waiting, 'SIGKILL');
    await vi.waitFor(() => expect(pids(pool!)).not.toContain(waiting));
    expect((await pool.analyse(FENS[2]!, AT)).fen).toBe(FENS[2]);
  });
});
