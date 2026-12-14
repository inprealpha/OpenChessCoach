// An Engine that can't start fails loudly instead of leaving its callers waiting.
import { describe, expect, it } from 'vitest';
import { INITIAL_FEN as START } from '../src/chess.ts';
import { counterplaySession } from '../src/counterplay.ts';
import { EngineCancelled } from '../src/engine.ts';
import { EngineStartError, UciEngine, type UciTransport } from '../src/uci-engine.ts';

function transport(answer: boolean): UciTransport & { fail(message: string): void; line(text: string): void; sent: string[] } {
  const sent: string[] = [];
  let onLine: (line: string) => void = () => undefined;
  let onError: (error: Error) => void = () => undefined;
  return {
    sent,
    line: (text) => onLine(text),
    send: (cmd) => {
      sent.push(cmd);
      if (!answer) return;
      if (cmd === 'uci') queueMicrotask(() => onLine('uciok'));
      if (cmd === 'isready') queueMicrotask(() => onLine('readyok'));
    },
    listen: (handler) => (onLine = handler),
    onError: (handler) => (onError = handler),
    close: () => undefined,
    fail: (message) => onError(new Error(message)),
  };
}

describe('starting the Engine', () => {
  it('is ready once the Engine answers', async () => {
    await expect(new UciEngine(transport(true), { threads: 1, deterministic: true }).whenReady()).resolves.toBeUndefined();
  });

  it('can check search threads before accepting real work, then discards the trial search', async () => {
    const t = transport(true);
    const engine = new UciEngine(t, { threads: 2, deterministic: false, probeSearch: true });
    const next = engine.analyse(START, { depth: 10, multiPv: 1 });
    await new Promise((r) => setTimeout(r, 0));
    expect(t.sent.slice(-2)).toEqual(['position startpos', 'go depth 4']);
    t.line('info depth 4 score cp 20 pv e2e4');
    t.line('bestmove e2e4');
    await engine.whenReady();
    expect(t.sent.slice(-5)).toEqual(['ucinewgame', 'isready', 'setoption name MultiPV value 1', `position fen ${START}`, 'go depth 10']);
    t.line('bestmove e2e4');
    await expect(next).resolves.toMatchObject({ lines: [] });
  });

  it('reports a failed search thread as a startup failure even after readyok', async () => {
    const t = transport(true);
    const engine = new UciEngine(t, { threads: 2, deterministic: false, probeSearch: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(t.sent.at(-1)).toBe('go depth 4');
    t.fail('Failed thread');
    await expect(engine.whenReady()).rejects.toBeInstanceOf(EngineStartError);
  });

  it('fails when the Engine never answers', async () => {
    const engine = new UciEngine(transport(false), { threads: 1, deterministic: true, startTimeoutMs: 20 });
    await expect(engine.whenReady()).rejects.toBeInstanceOf(EngineStartError);
  });

  it('fails as soon as the transport reports an error', async () => {
    const t = transport(false);
    const engine = new UciEngine(t, { threads: 4, deterministic: false });
    t.fail('Out of memory');
    await expect(engine.whenReady()).rejects.toThrow('Out of memory');
  });
});

describe('playing a move', () => {
  /** An Engine that answers every search with 1… e5 and records the positions it is given. */
  function recording(): { engine: UciEngine; positions: string[] } {
    const positions: string[] = [];
    let onLine: (line: string) => void = () => undefined;
    const engine = new UciEngine(
      {
        send: (cmd) => {
          if (cmd === 'uci') queueMicrotask(() => onLine('uciok'));
          if (cmd === 'isready') queueMicrotask(() => onLine('readyok'));
          if (cmd.startsWith('position')) positions.push(cmd);
          if (cmd.startsWith('go')) queueMicrotask(() => onLine('bestmove e7e5'));
        },
        listen: (handler) => (onLine = handler),
        close: () => undefined,
      },
      { threads: 1, deterministic: true },
    );
    return { engine, positions };
  }

  const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

  it('plays from the game’s start and its moves when it has them, so it sees repetitions', async () => {
    const { engine, positions } = recording();
    await expect(engine.bestMove(AFTER_E4, { skill: 20, depth: 4, history: { startFen: START, moves: ['e2e4'] } })).resolves.toBe('e7e5');
    expect(positions).toEqual([`position fen ${START} moves e2e4`]);
  });

  it('plays from the bare position without them', async () => {
    const { engine, positions } = recording();
    await engine.bestMove(AFTER_E4, { skill: 20, depth: 4 });
    await engine.bestMove(START, { skill: 20, depth: 4, history: { startFen: START, moves: [] } });
    expect(positions).toEqual([`position fen ${AFTER_E4}`, `position fen ${START}`]);
  });
});

describe('the search queue', () => {
  /** An Engine that answers a search only when told to, and records every command it is sent. */
  function manual(threads = 1, deterministic = true) {
    const t = transport(true);
    const engine = new UciEngine(t, { threads, deterministic });
    return { engine, sent: t.sent, line: t.line, finish: () => t.line('bestmove e2e4') };
  }
  const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

  it.each([1, 4])('isolates comparisons and restores %i thread(s) before analysis or play', async (threads) => {
    const { engine, sent, finish } = manual(threads, false);
    await engine.whenReady();
    sent.length = 0;
    const compare = () => engine.analyse(START, { multiPv: 1, nodes: 6000, reproducible: true });
    const normal = () => engine.analyse(START, { multiPv: 5, depth: 10 });
    const jobs = [normal(), compare(), compare(), normal(), normal(), compare(), engine.bestMove(START, { skill: 8, depth: 5 })];
    await Promise.resolve();
    expect(sent).toEqual(['setoption name MultiPV value 5', `position fen ${START}`, 'go depth 10']);
    for (const job of jobs) {
      finish();
      await job;
    }
    const one = threads > 1 ? ['setoption name Threads value 1'] : [];
    const restore = threads > 1 ? [`setoption name Threads value ${threads}`] : [];
    expect(sent.filter(cmd => /^(go |ucinewgame|setoption name Threads)/.test(cmd))).toEqual([
      'go depth 10', 'ucinewgame', ...one, 'go nodes 6000', 'ucinewgame', 'go nodes 6000',
      'ucinewgame', ...restore, 'go depth 10', 'go depth 10',
      'ucinewgame', ...one, 'go nodes 6000', 'ucinewgame', ...restore, 'go depth 5',
    ]);
  });

  it('rejects partial and queued comparisons on stop, then returns to normal analysis', async () => {
    const { engine, sent, line, finish } = manual(2, false);
    await engine.whenReady();
    const options = { multiPv: 1, nodes: 150_000, reproducible: true };
    const depths: number[] = [];
    const first = engine.analyse(START, options, partial => depths.push(partial.depth));
    const queued = engine.analyse(START, options);
    await Promise.resolve();
    line('info depth 5 score cp 42 pv e2e4');
    engine.stop();
    engine.stop();
    const next = engine.analyse(START, { multiPv: 5, depth: 10 });
    expect(sent.filter(cmd => cmd === 'stop')).toHaveLength(1);
    line('info depth 6 score cp 45 pv e2e4');
    expect(depths).toEqual([5]);
    finish();
    await expect(first).rejects.toBeInstanceOf(EngineCancelled);
    await expect(queued).rejects.toBeInstanceOf(EngineCancelled);
    expect(sent.slice(-5, -3)).toEqual(['ucinewgame', 'setoption name Threads value 2']);
    finish();
    await expect(next).resolves.toMatchObject({ lines: [] });
  });

  it('drains a cancelled search before retrying and caches only the completed score', async () => {
    const { engine, sent, line, finish } = manual(2, false);
    await engine.whenReady();
    const session = counterplaySession((fen, options) => engine.analyse(fen, options));
    const root = { startFen: START, fen: START, moves: [], end: undefined };
    const stop = new AbortController();
    const first = session.search(stop.signal)(root, 6000);
    await Promise.resolve();
    expect(sent).toContain('setoption name Threads value 1');
    line('info depth 5 score cp 42 pv e2e4');
    stop.abort();
    const retry = session.search()(root, 6000);
    await Promise.resolve();
    expect(sent.at(-1)).toBe('stop');
    finish();
    await expect(first).rejects.toBeInstanceOf(EngineCancelled);
    expect(sent.at(-1)).toBe('go nodes 6000');
    line('info depth 8 score cp 21 pv e2e4');
    finish();
    await expect(retry).resolves.toMatchObject({ cp: 21 });
    await expect(session.search()(root, 6000)).resolves.toMatchObject({ cp: 21 });
    expect(sent.filter(cmd => cmd.startsWith('go '))).toHaveLength(2);
  });

  it('aborts a comparison without stopping or changing a job ahead of it', async () => {
    const { engine, sent, finish } = manual(2, false);
    const stop = new AbortController();
    await engine.whenReady();
    sent.length = 0;
    const running = engine.analyse(START, { multiPv: 5, depth: 10 });
    const queued = engine.analyse(START, { multiPv: 1, nodes: 6000, reproducible: true, signal: stop.signal });
    await Promise.resolve();
    stop.abort();
    await expect(queued).rejects.toBeInstanceOf(EngineCancelled);
    expect(sent).toEqual(['setoption name MultiPV value 5', `position fen ${START}`, 'go depth 10']);
    finish();
    await running;
  });

  it('sends the branch history and a root restriction after the node budget, with no leakage into another search', async () => {
    const { engine, sent, finish } = manual();
    const history = { startFen: START, moves: ['e2e4'] };
    const forced = engine.analyse(AFTER_E4, { multiPv: 1, nodes: 6000, history, searchMoves: ['c7c5', 'e7e5'] });
    const ordinary = engine.analyse(START, { multiPv: 2, depth: 8 });
    await new Promise((r) => setTimeout(r, 0));
    finish();
    await forced;
    finish();
    await ordinary;
    expect(sent.filter((cmd) => /^(go|position) /.test(cmd))).toEqual([
      `position fen ${START} moves e2e4`, 'go nodes 6000 searchmoves c7c5 e7e5',
      `position fen ${START}`, 'go depth 8',
    ]);
  });

  it('declines a stale history or illegal search before changing the Engine queue', async () => {
    const { engine, sent } = manual();
    const request = { multiPv: 1, nodes: 6000 };
    for (const moves of [[], ['d2d4'], ['e2e4', 'e2e4']]) {
      await expect(engine.analyse(AFTER_E4, { ...request, history: { startFen: START, moves } })).rejects.toThrow('history');
    }
    for (const searchMoves of [[], ['e2e4'], ['e7e5', 'e7e4'], ['b8c6 d7d6']]) {
      await expect(engine.analyse(AFTER_E4, { ...request, searchMoves })).rejects.toThrow('legal moves');
    }
    expect(sent.filter((cmd) => cmd.startsWith('go'))).toEqual([]);
  });

  it('drops a search that hasn’t started, and stops the one that has, so nobody waits on them', async () => {
    const { engine, sent, finish } = manual();
    await engine.whenReady();
    const stop = new AbortController();
    const running = engine.analyse(START, { multiPv: 1, depth: 10, signal: stop.signal });
    const queued = engine.analyse(AFTER_E4, { multiPv: 1, depth: 10, signal: stop.signal });
    const other = engine.analyse(START, { multiPv: 1, depth: 9 });
    await new Promise((r) => setTimeout(r, 0));
    stop.abort();
    finish();
    await expect(running).rejects.toBeInstanceOf(EngineCancelled);
    await expect(queued).rejects.toBeInstanceOf(EngineCancelled);
    expect(sent).toContain('stop');
    // The queued search never reached the Engine; the next one, with no signal, still runs.
    expect(sent).not.toContain(`position fen ${AFTER_E4}`);
    await new Promise((r) => setTimeout(r, 0));
    finish();
    await expect(other).resolves.toMatchObject({ fen: START });
  });
});
