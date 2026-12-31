// The desktop's Engine.
import { describe, expect, it, vi } from 'vitest';
import { INITIAL_FEN, legalMoves, outcomeOfLine, playLine } from '@chess-coach/shared/chess';
import { EngineCancelled, type AnalyseOptions, type Analysis, type Engine, type Waiting } from '@chess-coach/shared/engine';
import { parseSinglePgn } from '@chess-coach/shared/pgn';
import { explained } from '@chess-coach/shared/coach/brief';
import { createNodeEngine } from '../src/engine/node-engine.ts';
import { DESKTOP_ENGINE, EngineService } from '../src/engine/service.ts';
import { VERIFY_ENGINE } from '../src/verify/instance.ts';
import { SEED_GAME_PGN } from '../src/verify/seed.ts';

describe('the desktop’s Engine', () => {
  it('loads each Stockfish build once per process, whatever the thread count', async () => {
    const fetchBefore = globalThis.fetch;
    const [single, multi] = [createNodeEngine(1), createNodeEngine(2)];
    // Stockfish's loader takes it away, and the rest of the process needs it while a build loads.
    expect(globalThis.fetch).toBe(fetchBefore);
    expect(createNodeEngine(1)).toBe(single);
    expect(createNodeEngine(3)).toBe(multi);
    expect(createNodeEngine(4)).toBe(multi);
    expect(multi).not.toBe(single);
    await Promise.all([single, multi]);
  });

  it('gives a repeated search the same answer, whatever it searched before', async () => {
    // The test instances rely on this: they repeat a finished search's answer (helpers.ts).
    const { startFen, moves } = parseSinglePgn(SEED_GAME_PGN);
    const fens = playLine(startFen, moves).map((m) => m.fenAfter);
    expect(fens.length).toBeGreaterThan(20);
    const engine = await createNodeEngine(1);
    const first = new Map<string, unknown>();
    for (const fen of fens) first.set(fen, await engine.analyse(fen, VERIFY_ENGINE));
    for (const fen of fens.toReversed()) expect(await engine.analyse(fen, VERIFY_ENGINE)).toEqual(first.get(fen));
  });

  it('with the game’s moves, does not walk into a threefold repetition when it is better', async () => {
    // A fortress: White is a bishop up, but the bishop can't reach a pawn and no king can pass the
    // pawns, while Black's king shuffles. From the bare position the Engine plays Be2, the third
    // time that position occurs; given the moves so far it sees that, and plays on.
    const start = '4k3/8/3p3p/p1pPp1pP/PpP1PpP1/1P3P2/8/4KB2 w - - 0 1';
    const moves = ['f1d3', 'e8e7', 'd3f1', 'e7e8', 'e1d2', 'e8e7', 'f1e2', 'e7e8', 'd2c2', 'e8e7', 'c2d2', 'e7e8', 'e2f1', 'e8e7'];
    const line = playLine(start, moves);
    const fen = line.at(-1)?.fenAfter as string;
    const engine = await createNodeEngine(1);
    const bare = await engine.bestMove(fen, { skill: 20, depth: 10 });
    expect(outcomeOfLine(start, [...line, ...playLine(fen, [bare])])).toMatchObject({ reason: 'repetition' });
    const seen = await engine.bestMove(fen, { skill: 20, depth: 10, history: { startFen: start, moves } });
    expect(outcomeOfLine(start, [...line, ...playLine(fen, [seen])])).toBeUndefined();
  });

  it('grades the move that draws by threefold repetition from the draw, in a Review', async () => {
    // A queen up after 1. e4 e5 2. Qh5 Qg5 3. Qxg5, White brings a knight home for the third time:
    // the game is drawn, so 7. Ng1 throws the win away, though the bare position still reads +6.
    const moves = ['e2e4', 'e7e5', 'd1h5', 'd8g5', 'h5g5', 'b8c6', 'g1f3', 'c6b8', 'f3g1', 'b8c6', 'g1f3', 'c6b8', 'f3g1'];
    const service = new EngineService(() => createNodeEngine(), VERIFY_ENGINE);
    const last = (await service.gradeGame(moves)).at(-1);
    expect(last).toMatchObject({ ply: 13, san: 'Ng1', playedScore: { cp: 0 }, grade: 'Blunder' });
  });

  it('says the Engine stopped when a search fails, so that a browser can use its own', async () => {
    const cause = new Error('The Engine stopped (1).');
    const failing = { analyse: () => Promise.reject(cause) } as unknown as Engine;
    const service = new EngineService(() => Promise.resolve(failing), VERIFY_ENGINE);
    await expect(service.analyse(INITIAL_FEN)).rejects.toMatchObject({ code: 'engine-unavailable', cause });
    await expect(service.gradeGame(['e2e4'])).rejects.toMatchObject({ code: 'engine-unavailable', cause });
  });

  it('stops grading a game for a cancelled Review with a cancelled error', async () => {
    const service = new EngineService(() => createNodeEngine(), VERIFY_ENGINE);
    await expect(service.gradeGame(['e2e4', 'e7e5'], undefined, undefined, AbortSignal.abort())).rejects.toMatchObject({ code: 'cancelled' });
  });

  it('answers one request when another that shared its search is cancelled', async () => {
    let searches = 0;
    const engine = {
      analyse: (fen: string, { signal }: { signal?: AbortSignal }) => {
        searches++;
        return new Promise<Analysis>((resolve, reject) => {
          if (signal) signal.addEventListener('abort', () => reject(new EngineCancelled()));
          else resolve({ fen, depth: 1, lines: [] });
        });
      },
    } as unknown as Engine;
    const service = new EngineService(() => Promise.resolve(engine), VERIFY_ENGINE);
    const leaving = new AbortController();
    const first = service.analyse(INITIAL_FEN, undefined, leaving.signal);
    const second = service.analyse(INITIAL_FEN);
    await new Promise((r) => setTimeout(r));
    leaving.abort();
    await expect(first).rejects.toBeInstanceOf(EngineCancelled);
    await expect(second).resolves.toMatchObject({ fen: INITIAL_FEN });
    expect(searches).toBe(2);
  });

  it('lets one request go when its time is up, though another still wants the search', async () => {
    const service = new EngineService(() => Promise.resolve({ analyse: () => new Promise(() => undefined) } as unknown as Engine), VERIFY_ENGINE);
    void service.analyse(INITIAL_FEN);
    await expect(service.analyse(INITIAL_FEN, undefined, AbortSignal.timeout(5))).rejects.toBeInstanceOf(EngineCancelled);
  });

  it('grades a game for whoever opens its Review while it is graded ahead, not behind that', async () => {
    const order: Waiting[] = [];
    const queue: { fen: string; waiting: Waiting; done: () => void }[] = [];
    const engine = {
      lanes: 2,
      analyse: (fen: string, { waiting }: AnalyseOptions) => new Promise<Analysis>((resolve) => queue.push({ fen, waiting: waiting!, done: () => resolve({ fen, depth: 16, lines: [{ score: { cp: 0 }, depth: 16, pv: [legalMoves(fen)[0]!] }] }) })),
      hurry: (fen: string, _multiPv: number, waiting: Waiting) => queue.filter((job) => job.fen === fen).forEach((job) => (job.waiting = waiting)),
    } as unknown as Engine;
    const service = new EngineService(async () => engine, { depth: 16, multiPv: 5 });
    const moves = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6'];
    const both = [service.gradeGame(moves, undefined, undefined, undefined, 'nobody'), service.gradeGame(moves)];
    void Promise.all(both).catch(() => undefined);
    for (let i = 0; i <= moves.length; i++) {
      await new Promise((r) => setTimeout(r));
      const job = queue.shift()!;
      order.push(job.waiting);
      job.done();
    }
    await Promise.all(both);
    expect(order).toEqual(order.map(() => 'review'));
  });

  it('moves a search up in the queue when somebody waits for it after all', async () => {
    const hurried: Waiting[] = [];
    const done: (() => void)[] = [];
    const engine = {
      analyse: (fen: string) => new Promise<Analysis>((resolve) => done.push(() => resolve({ fen, depth: 1, lines: [] }))),
      hurry: (_fen: string, _multiPv: number, waiting: Waiting) => hurried.push(waiting),
    } as unknown as Engine;
    const service = new EngineService(() => Promise.resolve(engine), VERIFY_ENGINE);
    const asked = [service.analyse(INITIAL_FEN, undefined, undefined, 'nobody'), service.analyse(INITIAL_FEN, undefined, undefined, 'review'), service.analyse(INITIAL_FEN)];
    await vi.waitFor(() => expect(hurried).toEqual(['review', 'player']));
    expect(done).toHaveLength(1);
    done[0]!();
    await Promise.all(asked);
  });

  it('keeps winning Lesson moves sound at the desktop’s depth and still catches a drawing promotion', async () => {
    const service = new EngineService(() => createNodeEngine(1), DESKTOP_ENGINE);
    for (const [fen, uci] of [
      ['8/8/3k1K2/8/8/4P3/8/8 w - - 5 4', 'e3e4'],
      ['8/8/8/3k4/8/3K4/8/R7 w - - 4 3', 'a1a4'],
    ] as const) expect(['Best', 'Good']).toContain((await service.grade(fen, uci)).move.grade);
    const promotion = '8/2P5/8/8/3r4/8/2K5/k7 w - - 1 6';
    const queen = await service.grade(promotion, 'c7c8q');
    expect(queen.move.grade).toBe('Blunder');
    expect(explained(promotion, queen.move.uci, queen.replies[0]!.pv, queen.move.playedScore).result).toContain('stalemate');
    expect((await service.grade(promotion, 'c7c8r')).move.grade).toBe('Best');
  });

  it('grades a slower mate the Engine sees Good, and keeps the floor when it can’t see the mate', async () => {
    // Ra8 mates at once; Kf6 still mates in 4 and the Engine sees it, so nothing is given away.
    // With the queen, Kg5 still mates in 5, but at verify depth the Engine reports
    // +10.12, not a mate, so the material floor still applies: the floor only steps aside for a
    // mate the Engine reports.
    const service = new EngineService(() => createNodeEngine(), VERIFY_ENGINE);
    const slower = (await service.grade('7k/8/6K1/8/8/8/8/R7 w - - 0 1', 'g6f6')).move;
    const unseen = (await service.grade('7k/8/6K1/8/8/8/8/1Q6 w - - 0 1', 'g6g5')).move;
    expect([slower.grade, slower.playedScore]).toEqual(['Good', { mate: 4 }]);
    expect([unseen.grade, unseen.playedScore.mate]).toEqual(['Mistake', undefined]);
  });
});
