// An Engine that can't start fails loudly instead of leaving its callers waiting.
import { describe, expect, it } from 'vitest';
import { INITIAL_FEN } from '../src/chess.ts';
import { EngineCancelled } from '../src/engine.ts';
import { EngineCrashed, EngineStartError, UciEngine, type UciTransport } from '../src/uci-engine.ts';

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
    const next = engine.analyse(INITIAL_FEN, { depth: 10, multiPv: 1 });
    await new Promise((r) => setTimeout(r, 0));
    expect(t.sent.slice(-2)).toEqual(['position startpos', 'go depth 4']);
    t.line('info depth 4 score cp 20 pv e2e4');
    t.line('bestmove e2e4');
    await engine.whenReady();
    expect(t.sent.slice(-5)).toEqual(['ucinewgame', 'isready', 'setoption name MultiPV value 1', `position fen ${INITIAL_FEN}`, 'go depth 10']);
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

describe('an Engine that crashes', () => {
  it('fails the search it was in, the ones waiting and any asked for later, so nobody waits for ever', async () => {
    const t = transport(true);
    const engine = new UciEngine(t, { threads: 1, deterministic: true });
    await engine.whenReady();
    const running = engine.analyse(INITIAL_FEN, { depth: 10, multiPv: 5 });
    const waiting = engine.bestMove(INITIAL_FEN, { skill: 20, depth: 4 });
    await new Promise((r) => setTimeout(r, 0));
    t.fail('Out of bounds memory access');
    await expect(running).rejects.toBeInstanceOf(EngineCrashed);
    await expect(waiting).rejects.toBeInstanceOf(EngineCrashed);
    await expect(engine.analyse(INITIAL_FEN, { depth: 10, multiPv: 5 })).rejects.toThrow('Out of bounds memory access');
    expect(t.sent.filter((cmd) => cmd.startsWith('go'))).toHaveLength(1);
  });
});

describe('playing a move', () => {
  it('isolates each endgame search from earlier searches and restores normal threads for play', async () => {
    const t = transport(true);
    const engine = new UciEngine(t, { threads: 3, deterministic: false });
    await engine.whenReady();
    const end = '8/8/8/3k4/8/3K4/8/R7 w - - 4 3';
    const first = engine.analyse(end, { depth: 14, multiPv: 5 });
    const second = engine.analyse(end, { depth: 14, multiPv: 5 });
    const play = engine.bestMove(end, { skill: 10 });
    await new Promise((r) => setTimeout(r, 0));
    expect(t.sent.slice(-5)).toEqual(['setoption name Threads value 1', 'ucinewgame', 'setoption name MultiPV value 5', `position fen ${end}`, 'go depth 14']);
    t.line('bestmove a1d1');
    expect(t.sent.filter((s) => s === 'ucinewgame')).toHaveLength(2);
    t.line('bestmove a1d1');
    expect(t.sent.slice(-6)[0]).toBe('setoption name Threads value 3');
    t.line('bestmove a1d1');
    await Promise.all([first, second, play]);
  });
  it('ends a search at a depth or a number of positions, whichever comes first', async () => {
    const t = transport(true);
    const engine = new UciEngine(t, { threads: 1, deterministic: false });
    await engine.whenReady();
    const search = engine.analyse(INITIAL_FEN, { depth: 14, multiPv: 5, nodes: 3_000_000 });
    await new Promise((r) => setTimeout(r, 0));
    expect(t.sent.at(-1)).toBe('go depth 14 nodes 3000000');
    t.line('bestmove e2e4');
    await search;
  });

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

  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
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

describe('a weakened Engine', () => {
  it('forgets the deep searches before it, and full strength keeps them', async () => {
    const sent: string[] = [];
    let onLine: (line: string) => void = () => undefined;
    const engine = new UciEngine(
      {
        send: (cmd) => {
          sent.push(cmd);
          if (cmd === 'uci') queueMicrotask(() => onLine('uciok'));
          if (cmd === 'isready') queueMicrotask(() => onLine('readyok'));
          if (cmd.startsWith('go')) queueMicrotask(() => onLine('bestmove e2e4'));
        },
        listen: (handler) => (onLine = handler),
        close: () => undefined,
      },
      { threads: 1, deterministic: false },
    );
    const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const clears = () => sent.filter((cmd) => cmd === 'setoption name Clear Hash').length;
    await engine.bestMove(START, { skill: 20, depth: 12 });
    expect(clears()).toBe(0);
    await engine.bestMove(START, { skill: 0, depth: 1 });
    expect(clears()).toBe(1);
    expect(sent.indexOf('setoption name Clear Hash')).toBeLessThan(sent.lastIndexOf('go depth 1'));
  });
});

describe('cancelling a search', () => {
  /** An Engine that answers a search only when told to, and records every command it is sent. */
  function manual(): { engine: UciEngine; sent: string[]; finish: () => void } {
    const sent: string[] = [];
    let onLine: (line: string) => void = () => undefined;
    const engine = new UciEngine(
      {
        send: (cmd) => {
          sent.push(cmd);
          if (cmd === 'uci') queueMicrotask(() => onLine('uciok'));
          if (cmd === 'isready') queueMicrotask(() => onLine('readyok'));
          if (cmd === 'stop') queueMicrotask(() => onLine('bestmove e2e4'));
        },
        listen: (handler) => (onLine = handler),
        close: () => undefined,
      },
      { threads: 1, deterministic: true },
    );
    return { engine, sent, finish: () => onLine('bestmove e2e4') };
  }
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

  it('drops a search that hasn’t started, and stops the one that has, so nobody waits on them', async () => {
    const { engine, sent, finish } = manual();
    await engine.whenReady();
    const stop = new AbortController();
    const running = engine.analyse(START, { multiPv: 1, depth: 10, signal: stop.signal });
    const queued = engine.analyse(AFTER_E4, { multiPv: 1, depth: 10, signal: stop.signal });
    const other = engine.analyse(START, { multiPv: 1, depth: 9 });
    await new Promise((r) => setTimeout(r, 0));
    stop.abort();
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
