// One Engine for the whole app, with a cache so each position is analysed once.
import { gradeFromAnalyses, type GameSoFar, type GradedMove } from '@chess-coach/shared/analysis';
import { recordedGameStatus, type PlayedMove } from '@chess-coach/shared/chess';
import { MOST_NODES, type Analysis, type EngineLine, type PlayOptions } from '@chess-coach/shared/engine';
import { noBlunder } from '@chess-coach/shared/quick-look';
import { findThreat, type Threat } from '@chess-coach/shared/threat';
import { EngineCrashed } from '@chess-coach/shared/uci-engine';
import { api } from '../api.svelte.ts';
import { BrowserEngine, buildFor } from './browser-engine.ts';
import { desktopFirst } from './desktop-first.ts';
import { engineCode, keepEngine } from './engine-files.ts';

let starting: Promise<BrowserEngine> | undefined;
// A plain cache, not state: nothing renders from it.
// eslint-disable-next-line svelte/prefer-svelte-reactivity
const cache = new Map<string, Search>();

interface Search {
  result: Promise<Analysis>;
  /** What it has found so far, and who hears about more. */
  soFar?: Analysis;
  following: ((a: Analysis) => void)[];
  over?: true;
}

export const engineStatus = $state<{ error: string | null; ready: boolean }>({ error: null, ready: false });
let resume: (() => void) | undefined;
/** After a start that failed, the next is this far off, then twice as far each time, up to a minute. */
const RETRY_MS = 10_000;
let failures = 0;
/** The Engine that runs, and how often one crashed since the last search that ended. */
let running: BrowserEngine | undefined;
let crashes = 0;
/** Several search threads don't work in this browser, so nothing tries them again until the page is opened anew. */
let oneThread = false;

/** Initial searches wait together. Reconnecting and pressing Retry at the same
 * time must start one worker and produce just one reply to the Player's move. */
export function retryEngine(): void {
  const retry = resume;
  resume = undefined;
  retry?.();
}

/** The search threads this browser can give the Engine: several only on an isolated page (https, or the desktop itself). */
function engineThreads(): number {
  const isolated = typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated;
  return !api.engine.singleThread && !oneThread && isolated ? Math.min(4, Math.max(2, (navigator.hardwareConcurrency || 2) - 1)) : 1;
}

/** Keeps the Engine this browser uses on the device, for playing without the desktop. False when it couldn't be kept. */
export function keepEngineHere(): Promise<boolean> {
  return keepEngine(buildFor(engineThreads()));
}

/** Starts the Engine once its code is here: the time limit is for starting, never for a slow download. */
async function startEngine(code: Blob, threads: number): Promise<BrowserEngine> {
  // Several threads can hang in some browsers, and one thread is next. One thread is only ever slow, on a busy device.
  const e = new BrowserEngine(code, { threads, deterministic: api.engine.singleThread, startTimeoutMs: threads > 1 ? 20_000 : 60_000 });
  try {
    await e.whenReady();
    running = e;
    engineStatus.ready = true;
    engineStatus.error = null;
    failures = 0;
    return e;
  } catch (err) {
    e.dispose();
    throw err;
  }
}

/** Waits before the next start, or until the Player presses Retry. Searches stay alive meanwhile. */
async function pause(message: string): Promise<void> {
  engineStatus.error = message;
  const timer = setTimeout(retryEngine, Math.min(60_000, RETRY_MS * 2 ** failures++));
  await new Promise<void>((resolve) => { resume = resolve; });
  clearTimeout(timer);
  engineStatus.error = null;
}

/**
 * A search, in a new Engine when the one it ran in crashed. Safari's compiler for WebAssembly now and
 * then breaks a Stockfish that worked a second before, and the same search then works in a new one (#323).
 */
async function search<T>(ask: (e: BrowserEngine) => Promise<T>): Promise<T> {
  for (;;) {
    const e = await engine();
    try {
      const answer = await ask(e);
      crashes = 0;
      return answer;
    } catch (err) {
      if (!(err instanceof EngineCrashed)) throw err;
      replace(e);
    }
  }
}

/** Every search in a crashed Engine comes here, and the first one replaces it. */
function replace(crashed: BrowserEngine): void {
  if (running !== crashed) return;
  running = undefined;
  engineStatus.ready = false;
  if (crashed.threads > 1) {
    oneThread = true;
    void keepEngineHere().catch(() => undefined);
  }
  crashed.dispose();
  starting = undefined;
  // Once is bad luck. An Engine that keeps crashing would only use up the battery.
  if (++crashes > 2) {
    starting = pause('The Engine keeps stopping.').then(() => {
      starting = undefined;
      return engine();
    });
  }
}

/**
 * The app's one Engine. The multi-threaded build is tried where the browser allows it; if it
 * can't start, the single-threaded build is tried once, and if that fails too the Player is told
 * and the app tries again by itself: a desktop can be too busy to send the Engine in time.
 */
export function engine(): Promise<BrowserEngine> {
  starting ??= (async () => {
    const connection = api.reconnects;
    const threads = engineThreads();
    try {
      const code = await engineCode(buildFor(threads));
      if (threads > 1) {
        try {
          return await startEngine(code, threads);
        } catch {
          // This browser can't run it with threads: one thread below, a build of its own.
        }
      }
      if (threads === 1) return await startEngine(code, 1);
      const single = await startEngine(await engineCode(buildFor(1)), 1);
      oneThread = true;
      void keepEngine(buildFor(1)).catch(() => undefined);
      return single;
    } catch {
      // On plain HTTP the Engine files may not have loaded before the Wi-Fi
      // dropped. Keep pending searches alive instead of caching rejections.
      if (api.reconnects === connection || api.state !== 'online') await pause(api.state === 'online' ? 'The Engine couldn’t start in this browser. The app keeps trying.' : 'The Engine couldn’t start. Check your connection.');
      engineStatus.error = null;
      starting = undefined;
      return engine();
    }
  })();
  return starting;
}

/** The Engine's move in a position, for Engine Games. */
export async function bestMove(fen: string, options: PlayOptions): Promise<string> {
  return search((e) => e.bestMove(fen, options));
}

/** Deep enough to see a fork and what it wins; the numbers in practise-forks.ts were measured with it. */
const QUICK_DEPTH = 10;

/** A quick search of one line: a dozen of these fit into the time of one full search. Kept nowhere. */
export function quickLook(fen: string, signal?: AbortSignal): Promise<Analysis> {
  return search((e) => e.analyse(fen, { multiPv: 1, depth: QUICK_DEPTH, nodes: MOST_NODES, ...(signal ? { signal } : {}) }));
}

/** The best line from a quick search, for the opponent's choice. */
export async function quickLine(fen: string, signal?: AbortSignal): Promise<EngineLine | undefined> {
  return (await quickLook(fen, signal)).lines[0];
}

/** Analyses a position at the configured depth, with the configured lines unless told fewer. Progress updates stream to every caller's `onProgress`, from what is known already. */
export function analyse(fen: string, onProgress?: (a: Analysis) => void, multiPv = api.engine.multiPv): Promise<Analysis> {
  const key = `${fen}|${api.engine.depth}|${multiPv}`;
  let hit = cache.get(key);
  if (!hit) {
    const asked: Search = { following: [], result: Promise.resolve({ fen, depth: 0, lines: [] }) };
    if (recordedGameStatus(fen, 1) !== 'ended') {
      asked.result = search((e) => e.analyse(fen, { multiPv, depth: api.engine.depth, nodes: MOST_NODES }, (soFar) => {
        asked.soFar = soFar;
        for (const f of asked.following) f(soFar);
      }));
    }
    // Whoever followed it is let go once it is over: each held its whole screen in memory for as long as the app was open.
    const over = () => { asked.over = true; asked.following = []; };
    asked.result.then(over, over);
    hit = asked;
    cache.set(key, hit);
    if (cache.size > 500) cache.delete(cache.keys().next().value as string);
  }
  const { soFar } = hit;
  // Never at once: an effect that asks must not come to depend on what its callback reads.
  if (onProgress && soFar) queueMicrotask(() => onProgress(soFar));
  if (onProgress && !hit.over) hit.following.push(onProgress);
  return hit.result;
}

/**
 * The opponent's threat in a position, for the Board and Engine Games: from the same cached
 * analyses as the board's lines, so a position already analysed costs one more search, of one
 * line, as on the desktop.
 */
export function threat(fen: string): Promise<Threat | undefined> {
  return findThreat((f, multiPv) => analyse(f, undefined, multiPv), fen);
}

/** The opponent's threat for a Review: from the desktop's Engine, which graded the game, unless it can't be reached. */
export function threatOnDesktop(fen: string): Promise<Threat | undefined> {
  return desktopFirst(
    api.state === 'online',
    async () => (await api.request('engine.threat', { fen })).threat ?? undefined,
    () => threat(fen),
  );
}

/**
 * Grades a move the Engine way: the analyses before and after it, nothing else. The one
 * after is needed only for a move the one before didn't list. With the game so far, a move that
 * repeats a position a third time is graded as the draw it is. `onFine` is called as soon as the
 * move can't turn out a Blunder any more.
 */
export async function gradeMove(ply: number, fenBefore: string, uci: string, fenAfter: string, game?: GameSoFar, onFine?: () => void): Promise<GradedMove> {
  const before = await analyse(fenBefore, onFine && ((soFar) => { if (noBlunder(uci, soFar, undefined, game)) onFine(); }));
  const listed = before.lines.some((l) => l.pv[0] === uci);
  const after = listed ? undefined : await analyse(fenAfter, onFine && ((soFar) => { if (noBlunder(uci, before, soFar, game)) onFine(); }));
  return gradeFromAnalyses(ply, uci, before, after, game);
}

/**
 * Grades the Player's move in an Engine Game: in the browser, or on the desktop while the browser's
 * Engine is still being downloaded, so the first move away from home doesn't wait for it.
 * A Review takes no grade from a browser, so the desktop looks at the move meanwhile, after all that
 * anybody waits for: the Review is there when the game ends. `onDesktop` hears its grade, which is
 * the one that counts: it looks deeper, and now and then sees a Blunder where the browser saw a Mistake.
 */
export async function gradeInPlay(ply: number, fenBefore: string, uci: string, fenAfter: string, game: { startFen: string; moves: readonly PlayedMove[] }, onFine: () => void, onDesktop: (g: GradedMove) => void): Promise<GradedMove> {
  const here = gradeMove(ply, fenBefore, uci, fenAfter, game, onFine);
  if (api.state !== 'online') return here;
  const waits = !engineStatus.ready;
  const soFar = { startFen: game.startFen, moves: game.moves.map((m) => m.uci) };
  const there = api.request('engine.grade', { fen: fenBefore, uci, ply, ahead: !waits, game: soFar }).then((r) => {
    onDesktop(r.move);
    return r.move;
  });
  if (waits) return Promise.any([here, there]);
  there.catch(() => undefined);
  return here;
}

/** A variation can explain the reply even if the move was outside the top
 * candidates. Both searches are already needed to grade it. */
export async function analyseMove(ply: number, fenBefore: string, uci: string, fenAfter: string, game?: GameSoFar) {
  const [before, after] = await Promise.all([analyse(fenBefore), analyse(fenAfter)]);
  const move = gradeFromAnalyses(ply, uci, before, after, game);
  return { move, reply: after.lines[0]?.pv[0] };
}

/**
 * Grades a move for Coach work, such as a Lesson turn: on the desktop's Engine, so the Move Grade
 * matches the facts the Coach is given, and in the browser when the desktop can't be reached.
 */
export function gradeForCoach(ply: number, fenBefore: string, uci: string, fenAfter: string): Promise<GradedMove> {
  return desktopFirst(
    api.state === 'online',
    async () => (await api.request('engine.grade', { fen: fenBefore, uci, ply })).move,
    () => gradeMove(ply, fenBefore, uci, fenAfter),
  );
}

/** The Engine's lines for Coach work: from the desktop unless it can't be reached. */
export function analyseForCoach(fen: string): Promise<Analysis> {
  return desktopFirst(api.state === 'online', () => api.request('engine.analyse', { fen }), () => analyse(fen));
}
