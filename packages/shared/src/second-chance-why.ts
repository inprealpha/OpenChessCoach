// Why a second chance fails or works when neither move wins anything at once: what the
// first move of a line threatens, what the line wins a few moves later, and which threat a sound move
// stops. The facts in coach/explain.ts stop at the first quiet move, and most mistakes are punished by one.
// Everything here is an Engine line, counted as coach/explain.ts counts it. A threat is the Engine's best line
// when the other side passes, so it is searched for, never guessed. They come with the answer to a
// try (chance-answer.ts), never before it: comparing with the better move would tell what it is.
import type { GradedMove } from './analysis.ts';
import { isCheck, isLegalUci, isValidFen, outcomeOf, turnOf, type Side } from './chess.ts';
import { whatItComesTo } from './comes-to.ts';
import { lineOutcome, materialBalance, readLine, VALUE, worthSaying, type LineOutcome, type LinePly } from './coach/explain.ts';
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
  /** What a move comes to by the end of the lines, in words, for when nothing else shows why it fails (comes-to.ts). It may name the best move. */
  comes?: string;
}

/** What a sound move does. */
export interface SoundPoint extends LinePoint {
  /** What the other side was threatening before the move, and can't profit from after it. */
  stops?: ScoredLine;
}

/** Both sides of a graded move: what the line that answers it does, and what the best move does. */
export interface MovePoints {
  game: LinePoint;
  best: SoundPoint;
  /** The line that answers the move, when the graded game holds none: the game's last move, mostly. */
  replies?: string[];
}

export type Analyse = (fen: string, multiPv?: number) => Promise<Analysis>;

/** How many moves of the side that starts the line are looked at for a threat. */
const THREAT_MOVES = 2;
/** Material won further into the line than this is too far off to be the reason for its first move. */
const LATEST_PLY = 9;
/** Plies the line must go on for after material is won, to show it stays won. */
const STAYS_PLIES = 3;
/** Material swings below this, in pawns, are left unsaid, as in coach/explain.ts. */
const MIN_GAIN = 2;

/** From this score on, in centipawns, scores hardly grow with material, so they can't confirm a count: only that it stays does. */
const DECISIVE = 700;

/** Pieces from the biggest down. */
const biggest = (roles: LineOutcome['gains']) => [...roles].sort((a, b) => VALUE[b] - VALUE[a]);

const takes = (p: LinePly | undefined) => !!p && (!!p.captured || !!p.promotion);

/** Whether a line that goes after a piece starts by facing it with one of its own kind, which it could take first: a trade on offer. */
function offersTrade([move, , take]: readonly LinePly[]): boolean {
  return !!move && !move.captured && take?.captured === move.role && take.from === move.to && isLegalUci(move.fenAfter, `${take.capturedAt}${move.to}`);
}

/** What `threat` wins after a pass in `fen`; undefined when it isn't worth saying. */
export function threatOutcome(fen: string, threat: ScoredLine): LineOutcome | undefined {
  const passed = nullMoveFen(fen);
  if (!passed) return undefined;
  const plies = readLine(passed, threat.pv);
  const o = lineOutcome(turnOf(passed), plies, threat.score);
  if (!o.mate && offersTrade(plies)) return undefined;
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
 * Where a line wins material for the side that starts it, at once or after quiet moves. The exchange
 * that wins it counts as in coach/explain.ts, and from then on the side is never less than that much
 * up at a quiet moment, to the line's end. For a line that answers a move, `played` is that move and
 * the position before it: taking back what it took wins nothing.
 */
export function winsLater(fen: string, line: ScoredLine, played?: { fen: string; san: string }): LinePoint['wins'] {
  const plies = readLine(fen, line.pv);
  const side = turnOf(fen);
  const start = materialBalance(played?.fen ?? fen, side);
  for (let from = 0; from < Math.min(plies.length, LATEST_PLY); from++) {
    // An exchange starts with a capture, check or promotion after a quiet move, by either side: a piece
    // that can't be saved often takes something before it goes.
    const last = from ? plies[from - 1]!.san : played?.san;
    if (!isForcing(plies[from]!.san) || (last && isForcing(last))) continue;
    const before = from ? plies[from - 1]!.fenAfter : fen;
    const o = lineOutcome(side, plies.slice(from), line.score);
    const to = from + o.line.length;
    if (o.mate || o.gain < MIN_GAIN || to > plies.length - STAYS_PLIES) continue;
    if (!worthSaying(o, before, line.score) && !(o.settled && (line.score.cp ?? 0) >= DECISIVE)) continue;
    const quiet = plies.map((p, i) => ({ i, fen: p.fenAfter })).filter(({ i }) => i >= to - 1 && !takes(plies[i + 1]) && (i === to - 1 || !takes(plies[i])));
    if (quiet.length > 1 && quiet.every((q) => materialBalance(q.fen, side) - start >= MIN_GAIN)) return { from, to };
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
    // A piece that took something and is taken back carries nothing out.
    if (move.captured && plies[at + 1]?.capturedAt === move.to && threat.pv.some((uci, i) => i < 4 && uci.startsWith(move.to))) continue;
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

/** Whether a quiet `threat` of `fen`, played in `after`, still takes what it goes for: what the other side wins meanwhile makes up for it, which isn't stopping it. */
async function takesLater(analyse: Analyse, fen: string, after: string, threat: ScoredLine): Promise<boolean> {
  const [move] = readLine(after, [threat.pv[0]!]);
  const [prize] = biggest(threatOutcome(fen, threat)?.gains ?? []);
  if (!move || !prize || isForcing(move.san) || outcomeOf(move.fenAfter)) return false;
  const line = readLine(move.fenAfter, (await analyse(move.fenAfter, 1)).lines[0]?.pv ?? []);
  return line.slice(0, LATEST_PLY).some((p, i) => p.side === move.side && p.captured === prize && line[i + 1]?.capturedAt !== p.to);
}

/**
 * Why a move fails, from the line that answers it. `fen` is the position before the move, `best` the
 * best line there: a threat or a loss the best move allows as well is not why this one fails.
 */
export async function whyFails(analyse: Analyse, fen: string, uci: string, reply: ScoredLine, best: ScoredLine): Promise<LinePoint> {
  const [move] = readLine(fen, [uci]);
  if (!move || !reply.pv.length || reply.score.mate !== undefined) return {};
  const wins = lostLater(fen, move, reply, best);
  const threat = await firstThreat(analyse, move.fenAfter, reply);
  const [better] = readLine(fen, best.pv);
  const same = better && threat?.at === 0 ? readLine(better.fenAfter, [reply.pv[0]!])[0] : undefined;
  const there = same && (await threatIn(analyse, same.fenAfter));
  return {
    ...(wins ? { wins } : {}),
    ...(threat && there?.pv[0] !== threat.pv[0] ? { threat } : {}),
  };
}

/** Where the reply's line wins material that the best move keeps. */
function lostLater(fen: string, played: { san: string; fenAfter: string }, reply: ScoredLine, best: ScoredLine): LinePoint['wins'] {
  const wins = winsLater(played.fenAfter, reply, { fen, san: played.san });
  return wins && !losesAnyway(fen, best) ? wins : undefined;
}

/** Whether the side to move ends its own best line a piece's worth down as well. */
function losesAnyway(fen: string, best: ScoredLine): boolean {
  const plies = readLine(fen, best.pv);
  const last = plies.findLastIndex((p, i) => !takes(p) && !takes(plies[i + 1]));
  const side = turnOf(fen);
  return last >= 0 && materialBalance(plies[last]!.fenAfter, side) - materialBalance(fen, side) <= -MIN_GAIN;
}

/**
 * Why a sound move works, from the line that starts with it. `wrong` is the position after the move
 * that failed: a threat which that move makes or stops too is not why this one works.
 */
export async function whyWorks(analyse: Analyse, fen: string, line: ScoredLine, wrong?: string): Promise<SoundPoint> {
  const [move] = readLine(fen, line.pv);
  if (!move || line.score.mate !== undefined) return {};
  const wins = winsLater(fen, line);
  const [threat, danger] = await Promise.all([firstThreat(analyse, fen, line), threatIn(analyse, fen)]);
  // A check puts every threat off for a move, which isn't stopping it.
  const allows = async (after: string) => (await pays(analyse, after, danger!.pv[0]!)) || (await takesLater(analyse, fen, after, danger!));
  // A threat that the move which failed stops as well is no difference between the two. Mate at once is told all the same: it is what the position is about.
  const stops = danger && !isCheck(move.fenAfter) && !(await allows(move.fenAfter)) && (!wrong || danger.score.mate === 1 || await allows(wrong)) ? danger : undefined;
  const own = threat?.at === 0 && !(wrong && (await threatIn(analyse, wrong))?.pv[0] === threat.pv[0]);
  return { ...(wins ? { wins } : {}), ...(own ? { threat } : {}), ...(stops ? { stops } : {}) };
}

/** What the best move in the position wins, by the Engine's line. */
export function chanceIn(m: GradedMove): 'mate' | 'material' | null {
  const best = m.candidates[0];
  if (!best) return null;
  const outcome = lineOutcome(m.side, readLine(m.fenBefore, best.pv), best.score);
  if (outcome.gain <= 0 || !worthSaying(outcome, m.fenBefore, best.score)) return winsLater(m.fenBefore, best) ? 'material' : null;
  return outcome.mate ? 'mate' : 'material';
}

/**
 * Whether the Engine's score of a line from `fen` bears out that `side` comes out a pawn ahead in it: it
 * stands a pawn better than the material on the board. With less, the pawn mostly comes back, or the other
 * side has enough for it: played on with Stockfish, 12 of 124 such pawns were not won, against 31 of 186 without this.
 */
export const worthAPawn = (fen: string, side: Side, { cp }: Score): boolean => cp === undefined || cp / 100 - materialBalance(fen, side) >= 1;

/** Whether the best line soon wins a pawn, or wins one back, and keeps it: too little for `chanceIn`, but often all that a Mistake let go. */
export const pawnIn = (m: GradedMove): boolean => winsPawn(m.fenBefore, m.candidates[0]?.pv ?? [], m.candidates[0]?.score) >= 0;

/** The place in a line of the capture that wins the side that starts it a pawn, soon and to the line's end; -1 where none does. */
export function winsPawn(fen: string, line: readonly string[], score?: Score): number {
  const plies = readLine(fen, line);
  const side = turnOf(fen);
  const start = materialBalance(fen, side);
  if (score && !worthAPawn(fen, side, score)) return -1;
  const first = plies.findIndex((p) => p.side === side && takes(p));
  if (first < 0 || first >= 2 * THREAT_MOVES + 1) return -1;
  const after = plies.filter((p, i) => i >= first && !takes(plies[i + 1]) && (i === first || !takes(p) || !takes(plies[i - 1]) || p.side === side));
  // Two pieces for a rook count as a pawn more, and are no pawn.
  const pieces = (at: string) => materialBalance(at, side, { ...VALUE, pawn: 0 });
  if (after.length < STAYS_PLIES || pieces(after[0]!.fenAfter) !== pieces(fen)) return -1;
  const won = after.map((p) => materialBalance(p.fenAfter, side) - start);
  return won[0] === 1 && won.every((w) => w >= 1) ? first : -1;
}

/** The Engine's line after move `ply` (1-based) of a graded game: from the search after the move, which scored it. */
export function repliesTo(moves: readonly GradedMove[], ply: number): string[] {
  const m = moves[ply - 1];
  if (m?.repeats) return m.repeats === m.uci ? [] : [m.repeats];
  const next = moves[ply];
  const after = m && next?.fenBefore === m.fenAfter ? next.candidates[0]?.pv : undefined;
  return after ?? m?.candidates.find((c) => c.uci === m.uci)?.pv.slice(1) ?? [];
}

/** What the saved lines alone show, with no search: no threats, which take one each. */
export function savedPoints(m: GradedMove, replies: string[]): MovePoints {
  const best = m.candidates[0];
  if (!best) return { game: {}, best: {} };
  const reply = { pv: replies, score: negateScore(m.playedScore) };
  const lost = reply.score.mate === undefined ? lostLater(m.fenBefore, m, reply, best) : undefined;
  const won = best.score.mate === undefined ? winsLater(m.fenBefore, best) : undefined;
  return { game: lost ? { wins: lost } : {}, best: won ? { wins: won } : {} };
}

/** Why a graded move fails and why the best move works, with the searches that takes. */
export async function movePoints(analyse: Analyse, m: GradedMove, replies: string[]): Promise<MovePoints> {
  const best = m.candidates[0];
  if (!best) return { game: {}, best: {} };
  // The game's moves say why it fails: no line from the bare position does.
  if (m.repeats) return { game: {}, best: await whyWorks(analyse, m.fenBefore, best, m.fenAfter) };
  if (!replies.length && !outcomeOf(m.fenAfter)) {
    const found = (await analyse(m.fenAfter, 1)).lines[0]?.pv;
    return found?.length ? { ...(await movePoints(analyse, m, found)), replies: found } : { game: {}, best: {} };
  }
  const [game, works] = await Promise.all([
    whyFails(analyse, m.fenBefore, m.uci, { pv: replies, score: negateScore(m.playedScore) }, best),
    whyWorks(analyse, m.fenBefore, best, m.fenAfter),
  ]);
  return { game, best: works };
}

/** `movePoints` for a position that is over; where they don't show why the move fails, with what it comes to. */
export async function movePointsAndEnd(analyse: Analyse, m: GradedMove, replies: string[]): Promise<MovePoints> {
  const points = await movePoints(analyse, m, replies);
  if (m.repeats || points.game.wins || points.game.threat) return points;
  const comes = await whatItComesTo(analyse, m, points.replies ?? replies);
  return comes ? { ...points, game: { ...points.game, comes } } : points;
}
