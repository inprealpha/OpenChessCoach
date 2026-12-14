// Every search and continuation starts with the same legal history. A bare
// FEN would forget repetitions and could allow a reply after the game ended.
import { isValidFen, outcomeOf, outcomeOfLine, playUci, type Outcome, type PlayedMove } from './chess.ts';
import { EngineCancelled, type Engine, type Score } from './engine.ts';
import { gradeMove, isBadGrade, isSoundGrade, negateScore } from './grader.ts';

// A stored answer must pass the same searches and margins as a new answer.
export const CHECK_NODES = 150_000;
export const REPAIR_MARGIN = 90;

export interface Position {
  startFen: string;
  moves: readonly PlayedMove[];
  fen: string;
  end: Outcome;
}

export function advance(at: Position, uci: string): Position | undefined {
  if (at.end) return;
  const move = playUci(at.fen, uci);
  if (!move || move.uci !== uci) return;
  const moves = [...at.moves, move];
  return { startFen: at.startFen, moves, fen: move.fenAfter, end: outcomeOfLine(at.startFen, moves) };
}

export function replay(startFen: string, moves: readonly string[]): Position | undefined {
  if (!isValidFen(startFen)) return;
  let at: Position = { startFen, moves: [], fen: startFen, end: outcomeOf(startFen) };
  for (const uci of moves) {
    const next = advance(at, uci);
    if (!next) return;
    at = next;
  }
  return at;
}

// Internal comparisons only. A change of mate distance isn't a loss of material.
const MATE = 1_000_000;
export function value(score: Score): number {
  return score.mate === undefined ? score.cp : score.mate > 0 ? MATE : -MATE;
}

export function cancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw new EngineCancelled();
}

interface Reading {
  uci: string;
  score: Score;
  cp: number; // From the side to move at the search root.
}

export type Search = (at: Position, nodes: number, force?: string) => Promise<Reading | undefined>;

export interface CounterplaySession {
  search(signal?: AbortSignal): Search;
}

export type CounterplaySource = Engine['analyse'] | CounterplaySession;

/** Use one session per exercise and Engine. Only completed, validated readings
 * can cross requests. In-flight work always belongs to its own AbortSignal. */
export function counterplaySession(analyse: Engine['analyse']): CounterplaySession {
  const cache = new Map<string, Reading>();
  return { search: signal => makeSearch(analyse, cache, signal) };
}

export function searches(source: CounterplaySource, signal?: AbortSignal): Search {
  const session = typeof source === 'function' ? counterplaySession(source) : source;
  return session.search(signal);
}

function terminal(uci: string, end: NonNullable<Outcome>): Reading {
  return end.winner ? { uci, cp: MATE, score: { mate: 1 } } : { uci, cp: 0, score: { cp: 0 } };
}

function makeSearch(analyse: Engine['analyse'], cache: Map<string, Reading>, signal?: AbortSignal): Search {
  return async (at, nodes, force) => {
    cancelled(signal);
    if (at.end) return;
    const child = force === undefined ? undefined : advance(at, force);
    if (force !== undefined && !child) return;
    if (child?.end) return terminal(child.moves.at(-1)!.uci, child.end);
    const history = { startFen: at.startFen, moves: at.moves.map(m => m.uci) };
    const key = JSON.stringify([at.fen, history, nodes, force]);
    const saved = cache.get(key);
    if (saved) {
      cache.delete(key);
      cache.set(key, saved);
      return saved;
    }
    const analysis = await analyse(at.fen, {
      multiPv: 1, nodes, history, signal, clearHash: true, reproducible: true,
      searchMoves: force === undefined ? undefined : [force],
    });
    cancelled(signal);
    const top = analysis.lines[0];
    const uci = top?.pv[0];
    if (analysis.fen !== at.fen || !top || !uci || (force !== undefined && uci !== force)) return;
    const next = child ?? advance(at, uci);
    if (!next || !(top.depth > 0) || !Number.isFinite(top.score.cp ?? top.score.mate) || top.score.mate === 0) return;
    const result = next.end ? terminal(uci, next.end) : { uci, cp: value(top.score), score: { ...top.score } };
    if (cache.size >= 64) cache.delete(cache.keys().next().value!);
    cache.set(key, result);
    return result;
  };
}

// Compare the scores even when the two searches happen to name the same
// move. An automatic Best for matching names would mask conflicting evidence.
function mistake(best: Reading, played: Score): boolean {
  return isBadGrade(gradeMove({ best: best.score, played, isTopMove: false, givesMate: false }).grade);
}

/** Require both opponent-move estimates to avoid a Mistake or Blunder. The
 * centipawn cap still matters when winning chances have nearly saturated. */
export async function assessFirst(search: Search, root: Position, first: Position) {
  const best = await search(root, CHECK_NODES);
  if (!best) return 'unclear';
  const forced = await search(root, CHECK_NODES, first.moves.at(-1)!.uci);
  if (!forced) return 'unclear';
  const after = await search(first, CHECK_NODES);
  if (!after) return 'unclear';
  const plausible = (score: Score) => best.cp - value(score) <= 135 && !mistake(best, score);
  const fromRoot = plausible(forced.score);
  if (fromRoot !== plausible(negateScore(after.score))) return 'unclear';
  if (!fromRoot && best.uci === forced.uci) return 'unclear';
  // Pass along the actual answer. A player who calculated the trap
  // correctly deserves to see what the opponent can do instead.
  return fromRoot ? after : { counter: after.uci };
}

export async function assessRepair(search: Search, first: Position, move: string) {
  const best = await search(first, CHECK_NODES);
  if (!best) return;
  const chosen = await search(first, CHECK_NODES, move);
  if (!chosen) return;
  // Near equality an Inaccuracy can cost only 55 centipawns. Keep the
  // absolute margin for positions where winning chances have flattened.
  const { grade } = gradeMove({ best: best.score, played: chosen.score, isTopMove: false, givesMate: false });
  const accepted = best.cp - chosen.cp <= REPAIR_MARGIN && isSoundGrade(grade);
  if (!accepted && best.uci === move) return;
  return { best, chosen, accepted, grade };
}

/** Shared by discovery and open attempts. Never offer a proof if its plan
 * would pass as a repair or its suggested replacement would fail. */
export async function assessProof(search: Search, root: Position, first: Position, plan: Position, r: string) {
  const best = await assessFirst(search, root, first);
  if (typeof best === 'string' || 'counter' in best) return best;
  if (best.cp < -180) return 'already-poor';
  const reply = await search(plan, CHECK_NODES, r);
  if (!reply) return 'unclear';
  // An app-defined Mistake can cost less than 170 near equality. Keep the
  // absolute test too, for clear losses in already lopsided positions.
  const costly = (score: Score) => best.cp - value(score) >= 170 || mistake(best, score);
  if (reply.cp < -90 || !costly(negateScore(reply.score))) return 'reply';
  const original = plan.moves.at(-1)!.uci;
  if (best.uci === original) return 'unclear';
  const spoiled = await assessRepair(search, first, original);
  if (!spoiled || spoiled.accepted || !costly(spoiled.chosen.score)) return 'unclear';
  if (reply.cp !== MATE) {
    const strongest = await search(plan, CHECK_NODES);
    if (!strongest) return 'unclear';
    if (mistake(strongest, reply.score)) {
      if (strongest.uci === r) return 'unclear';
      return advance(plan, strongest.uci)?.end?.winner ? 'finish' : 'inferior';
    }
  }
  const fix = await assessRepair(search, first, best.uci);
  if (!fix?.accepted) return 'unclear';
  return { repair: best.uci };
}
