// Why a second chance fails or works when neither move wins anything at once (ADR 0016): what the
// first move of a line threatens, what the line wins a few moves later, and which threat a sound move
// stops. The facts of ADR 0009 stop at the first quiet move, and most mistakes are punished by one.
// Everything here is an Engine line, counted as ADR 0009 counts it. A threat is the Engine's best line
// when the other side passes, so it is searched for, never guessed. They come with the answer to a
// try (chance-answer.ts), never before it: comparing with the better move would tell what it is.
import { isCheck, isValidFen, outcomeOf, turnOf, type Side } from './chess.ts';
import { lineOutcome, readLine, worthSaying, type LineOutcome, type LinePly } from './coach/explain.ts';
import type { Analysis, Score } from './engine.ts';
import { GRADE_THRESHOLDS, negateScore, winningChances } from './grader.ts';
import { isForcing, nullMoveFen } from './threat.ts';

/** An Engine line and its score, from the point of view of the side that starts it. */
export interface ScoredLine {
  pv: string[];
  score: Score;
}

/** What a line does for the side that makes its first move. */
export interface LinePoint {
  /** What that side would play next if the other side passed after the line's move `at` (0 is the first). */
  threat?: (ScoredLine & { at: number }) | undefined;
  /** The moves of the line, from `from` up to `to`, that win material which stays won to the line's end. */
  wins?: { from: number; to: number };
}

/** What a sound move does. */
export interface SoundPoint extends LinePoint {
  /** What the other side was threatening before the move, and can't profit from after it. */
  stops?: ScoredLine;
}

export type Analyse = (fen: string, multiPv?: number) => Promise<Analysis>;

/** How many moves of the side that starts the line are looked at for a threat. */
const THREAT_MOVES = 2;
/** Material won further into the line than this is too far off to be the reason for its first move. */
const LATEST_PLY = 9;
/** Plies the line must go on for after material is won, to show it stays won. */
const STAYS_PLIES = 3;
/** Material swings below this, in pawns, are left unsaid, as in ADR 0009. */
const MIN_GAIN = 2;

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };

/** `side`'s material minus the other side's, in pawns. */
function balance(fen: string, side: Side): number {
  let total = 0;
  for (const c of fen.split(' ')[0]!) total += (VALUE[c.toLowerCase()] ?? 0) * ((c < 'a') === (side === 'white') ? 1 : -1);
  return total;
}

const takes = (p: LinePly | undefined) => !!p && (!!p.captured || !!p.promotion);

/** What `threat` wins after a pass in `fen`; undefined when it isn't worth saying. */
export function threatOutcome(fen: string, threat: ScoredLine): LineOutcome | undefined {
  const passed = nullMoveFen(fen);
  if (!passed) return undefined;
  const o = lineOutcome(turnOf(passed), readLine(passed, threat.pv), threat.score);
  return o.gain > 0 && worthSaying(o, passed, threat.score) ? o : undefined;
}

/** The Engine's best line for the side not to move, had the other side passed, when it wins something. */
async function threatIn(analyse: Analyse, fen: string): Promise<ScoredLine | undefined> {
  if (!isValidFen(fen) || outcomeOf(fen) || isCheck(fen)) return undefined;
  const passed = nullMoveFen(fen);
  if (!passed || outcomeOf(passed)) return undefined;
  const best = (await analyse(passed, 1)).lines[0];
  if (!best?.pv.length) return undefined;
  const threat = { pv: best.pv, score: best.score };
  return threatOutcome(fen, threat) ? threat : undefined;
}

/**
 * Where a line wins material for the side that starts it, after a quiet move or more. The exchange
 * that wins it counts as ADR 0009 counts one, and from then on the side is never less than that much
 * up at a quiet moment, to the line's end. Material won at once is `lineOutcome`'s to say.
 */
export function winsLater(fen: string, line: ScoredLine): LinePoint['wins'] {
  const plies = readLine(fen, line.pv);
  const side = turnOf(fen);
  const start = balance(fen, side);
  for (let from = 1; from < Math.min(plies.length, LATEST_PLY); from++) {
    // An exchange starts with the side's own capture, check or promotion after a quiet move.
    if (plies[from]!.side !== side || !isForcing(plies[from]!.san) || isForcing(plies[from - 1]!.san)) continue;
    const before = plies[from - 1]!.fenAfter;
    const o = lineOutcome(side, plies.slice(from), line.score);
    const to = from + o.line.length;
    if (o.mate || o.gain < MIN_GAIN || to > plies.length - STAYS_PLIES || !worthSaying(o, before, line.score)) continue;
    const quiet = plies.map((p, i) => ({ i, fen: p.fenAfter })).filter(({ i }) => i >= to - 1 && !takes(plies[i + 1]) && (i === to - 1 || !takes(plies[i])));
    if (quiet.length > 1 && quiet.every((q) => balance(q.fen, side) - start >= MIN_GAIN)) return { from, to };
  }
  return undefined;
}

/** The first move of the line, among the side's first two, that threatens something it didn't before. */
async function firstThreat(analyse: Analyse, fen: string, line: ScoredLine): Promise<LinePoint['threat']> {
  const plies = readLine(fen, line.pv);
  for (let at = 0; at < Math.min(plies.length, 2 * THREAT_MOVES - 1); at += 2) {
    const move = plies[at]!;
    // A second move explains the first only when all before it was forced.
    if (at && !(isForcing(plies[at - 2]!.san) && isForcing(plies[at - 1]!.san))) return undefined;
    const threat = await threatIn(analyse, move.fenAfter);
    if (!threat) continue;
    // The line's own score is what the side gets without a free move.
    if (winningChances(threat.score) - winningChances(line.score) < GRADE_THRESHOLDS.Inaccuracy) continue;
    // Playable a move earlier with the same result: the move didn't make the threat.
    const before = at ? plies[at - 1]!.fenAfter : fen;
    if (await pays(analyse, before, threat.pv[0]!)) continue;
    return { at, ...threat };
  }
  return undefined;
}

/** Whether `uci`, played now in `fen`, wins something worth saying for the side that plays it. */
async function pays(analyse: Analyse, fen: string, uci: string): Promise<boolean> {
  const [move] = readLine(fen, [uci]);
  if (!move) return false;
  if (outcomeOf(move.fenAfter)) return move.san.endsWith('#');
  const reply = (await analyse(move.fenAfter, 1)).lines[0];
  if (!reply) return false;
  const score = negateScore(reply.score);
  const o = lineOutcome(move.side, readLine(fen, [uci, ...reply.pv]), score);
  return o.gain > 0 && worthSaying(o, fen, score);
}

/**
 * Why a move fails, from the line that answers it. `fen` is the position before the move, `best` the
 * best line there: a threat or a loss the best move allows as well is not why this one fails.
 */
export async function whyFails(analyse: Analyse, fen: string, uci: string, reply: ScoredLine, best: ScoredLine): Promise<LinePoint> {
  const [move] = readLine(fen, [uci]);
  if (!move || !reply.pv.length || reply.score.mate !== undefined) return {};
  const wins = winsLater(move.fenAfter, reply);
  const threat = await firstThreat(analyse, move.fenAfter, reply);
  const [better] = readLine(fen, best.pv);
  const same = better && threat?.at === 0 ? readLine(better.fenAfter, [reply.pv[0]!])[0] : undefined;
  const there = same && (await threatIn(analyse, same.fenAfter));
  return {
    ...(wins && !losesAnyway(fen, best) ? { wins } : {}),
    ...(threat && there?.pv[0] !== threat.pv[0] ? { threat } : {}),
  };
}

/** Whether the side to move ends its own best line a piece's worth down as well. */
function losesAnyway(fen: string, best: ScoredLine): boolean {
  const plies = readLine(fen, best.pv);
  const last = plies.findLastIndex((p, i) => !takes(p) && !takes(plies[i + 1]));
  const side = turnOf(fen);
  return last >= 0 && balance(plies[last]!.fenAfter, side) - balance(fen, side) <= -MIN_GAIN;
}

/** Why a sound move works, from the line that starts with it. */
export async function whyWorks(analyse: Analyse, fen: string, line: ScoredLine): Promise<SoundPoint> {
  const [move] = readLine(fen, line.pv);
  if (!move || line.score.mate !== undefined) return {};
  const wins = winsLater(fen, line);
  const [threat, danger] = await Promise.all([firstThreat(analyse, fen, line), threatIn(analyse, fen)]);
  // A check puts every threat off for a move, which isn't stopping it.
  const stops = danger && !isCheck(move.fenAfter) && !(await pays(analyse, move.fenAfter, danger.pv[0]!)) ? danger : undefined;
  return { ...(wins ? { wins } : {}), ...(threat?.at === 0 ? { threat } : {}), ...(stops ? { stops } : {}) };
}

