// From a finished Review, try the Player's move after a different opponent move.
// An existing line suggests the comparison. Four positions check it. A second
// pass looks for a capture that explains the difference on the two boards.
import { candidatesFrom, type Candidate, type GradedMove } from './analysis.ts';
import { isCheck, isValidFen, legalMoves, outcomeOfLine, playLine, playUci, turnOf, type PlayedMove, type Side } from './chess.ts';
import { readLine } from './coach/explain.ts';
import type { Analysis } from './engine.ts';
import { GRADE_THRESHOLDS, winningChances } from './grader.ts';

export type SameMoveSearch = (fen: string) => Promise<Analysis>;

export interface SameMoveStart {
  startFen: string;
  /** Includes the opponent move that reached this board. */
  moves: readonly PlayedMove[];
}

export interface SameMoveBranch {
  start: SameMoveStart;
  opponent: PlayedMove;
  /** Two UCI choices, in order of preference on this board. Others can be sound. */
  preferred: string;
  other: string;
  /** In a Review, an example starting with the less successful choice. */
  line: PlayedMove[];
}

type Board = 'actual' | 'alternative';

export interface SameMoveWitness {
  /** Play these UCI moves, including the first choice, on BOTH boards. */
  shared: string[];
  /** The only board with a legal capture on this square after the shared line. */
  branch: Board;
  resource: PlayedMove;
  square: string;
  /** One continuation on the other board, after the shared line. */
  parallel?: PlayedMove[];
}

interface Decision {
  ply: number;
  side: Side;
  /** The Player's move and the better choice in the actual game, in UCI. */
  played: string;
  answer: string;
}

export interface SameMove extends Decision {
  actual: SameMoveBranch;
  alternative: SameMoveBranch;
  /** Absent when the Engine confirms the reversal but we have no short board explanation. */
  witness?: SameMoveWitness;
}

export interface SameMoveCandidate extends Decision {
  actual: SameMoveStart;
  alternative: SameMoveStart;
  loss: number;
  best: number;
  replies: Candidate[];
}

function fen(at: SameMoveStart): string {
  return at.moves.at(-1)?.fenAfter ?? at.startFen;
}

/** Never continue through a draw, including at an intermediate position. */
function advance(start: SameMoveStart, uci: string): SameMoveStart | undefined {
  const move = playUci(fen(start), uci);
  if (!move) return;
  const moves = [...start.moves, move];
  if (!outcomeOfLine(start.startFen, moves)) return { startFen: start.startFen, moves };
}

function example(at: SameMoveStart, ucis: readonly string[]): PlayedMove[] {
  const shown: PlayedMove[] = [];
  for (const uci of ucis.slice(0, 5)) {
    const next = advance(at, uci);
    if (!next) break;
    shown.push(next.moves.at(-1)!);
    at = next;
  }
  return shown;
}

// The same UCI can turn a capture into a quiet move or give check on just one board.
function same(a: SameMoveStart, b: SameMoveStart, uci: string): boolean {
  const [x] = readLine(fen(a), [uci]);
  const [y] = readLine(fen(b), [uci]);
  return !!x && !!y && x.role === y.role && x.captured === y.captured && x.capturedAt === y.capturedAt
    && isCheck(x.fenAfter) === isCheck(y.fenAfter);
}

function sound(best: number, score: number): boolean {
  return Math.abs(best - score) <= 50 && winningChances({ cp: best }) - winningChances({ cp: score }) < GRADE_THRESHOLDS.Inaccuracy;
}

function costly(best: number, score: number): boolean {
  return best - score >= 100 && winningChances({ cp: best }) - winningChances({ cp: score }) >= GRADE_THRESHOLDS.Inaccuracy;
}

/** Rebuild the history and find leads in the existing Review without any searches. */
export function sameMoveCandidates(moves: readonly GradedMove[], side: Side): SameMoveCandidate[] {
  const startFen = moves[0]?.fenBefore;
  if (!startFen || !isValidFen(startFen)) return [];
  const path = playLine(startFen, moves.map(m => m.uci));
  if (path.length !== moves.length || moves.some((m, i) => m.ply !== i + 1 || m.side !== turnOf(m.fenBefore)
    || m.fenBefore !== path[i]?.fenBefore || m.fenAfter !== path[i]?.fenAfter || m.uci !== path[i]?.uci)) return [];

  const found: SameMoveCandidate[] = [];
  for (let i = 1; i + 1 < moves.length; i++) {
    const parent = { startFen, moves: path.slice(0, i - 1) };
    if (outcomeOfLine(startFen, parent.moves)) break;
    const prior = moves[i - 1]!;
    const player = moves[i]!;
    if (player.side !== side || player.grade === 'Best' || player.grade === 'Good' || player.winLoss < GRADE_THRESHOLDS.Inaccuracy || isCheck(player.fenBefore)) continue;
    const best = player.candidates[0];
    const before = prior.candidates[0]?.score.cp;
    // The next position independently scores the actual choice from the opponent's side.
    const replies = moves[i + 1]!.candidates;
    const reply = replies[0]?.score.cp;
    if (best?.score.cp === undefined || before === undefined || reply === undefined || player.playedScore.cp === undefined) continue;
    const cp = best.score.cp;
    if (Math.abs(before) > 225 || Math.abs(cp) > 225 || best.uci === player.uci || !costly(cp, player.playedScore.cp) || !costly(cp, -reply)) continue;
    if (best.pv[0] !== best.uci || replies[0]?.pv[0] !== replies[0]?.uci) continue;
    const actual = advance(parent, prior.uci);
    if (!actual || !advance(actual, player.uci) || !advance(actual, best.uci)) continue;
    for (const alt of prior.candidates) {
      if (alt.uci === prior.uci || alt.pv[0] !== alt.uci || alt.pv[1] !== player.uci || alt.score.cp === undefined || Math.abs(alt.score.cp) > 225) continue;
      const alternative = advance(parent, alt.uci);
      if (!alternative || isCheck(fen(alternative))) continue;
      if (![player.uci, best.uci].every(u => same(actual, alternative, u) && advance(alternative, u))) continue;
      found.push({ ply: player.ply, side, played: player.uci, answer: best.uci, actual, alternative, loss: player.winLoss, best: cp, replies });
    }
  }
  return found.sort((a, b) => b.loss - a.loss);
}

function branch(start: SameMoveStart, preferred: string, other: string, line: PlayedMove[]): SameMoveBranch {
  return { start, opponent: start.moves.at(-1)!, preferred, other, line };
}

type Search = (at: SameMoveStart | undefined) => Promise<Candidate[]>;

/**
 * After the common move, let the opponent find a reply on the board where
 * the move fails. Let the Player answer on the board where the move works.
 * Replay those moves on both boards. Ordinary best lines can hide the fork:
 * one side declines the sacrifice, the other never tries the fork.
 */
async function witness(good: SameMoveBranch, bad: SameMoveBranch, whereBad: Board, goodReplies: Candidate[], badReplies: Candidate[],
  advantage: number, search: Search): Promise<SameMoveWitness | undefined> {
  const shared = [good.preferred];
  let g = advance(good.start, good.preferred);
  let b = advance(bad.start, good.preferred);
  for (let step = 1; step <= 3 && g && b; step++) {
    const own = step === 2;
    const gc = goodReplies[0]?.score.cp;
    const bc = badReplies[0]?.score.cp;
    // Compare losses relative to each starting position, always from the Player's side.
    if (gc === undefined || bc === undefined || (own ? gc - bc : bc - gc) - advantage < 60) return;
    const take = own ? goodReplies : badReplies;
    const source = own ? g : b;
    const other = own ? b : g;
    const action = take[0]!;
    if (!same(g, b, action.uci)) {
      const resource = playUci(fen(source), action.uci);
      const square = action.uci.slice(2, 4);
      if (!resource?.san.includes('x')) return;
      if (legalMoves(fen(other)).some(u => u.slice(2, 4) === square && playUci(fen(other), u)?.san.includes('x'))) return;
      // An incidental capture is a poor lesson. It has to matter even when
      // checked again from the resulting position, against the best fallback.
      const next = take[1]?.score.cp;
      if (next === undefined || (own ? gc : bc) - next < 100) return;
      const checked = (await search(advance(source, action.uci)))[0]?.score.cp;
      if (checked === undefined || -checked - next < 100) return;
      const parallel = example(other, (own ? badReplies : goodReplies)[0]!.pv.slice(0, 2));
      return { shared, resource, square, parallel, branch: own ? (whereBad === 'actual' ? 'alternative' : 'actual') : whereBad };
    }
    if (step === 3) return;
    shared.push(action.uci);
    g = advance(g, action.uci);
    b = advance(b, action.uci);
    if (!g || !b) return;
    goodReplies = await search(g);
    badReplies = await search(b);
  }
}

const LIMIT = 9;

/** Up to nine desktop searches in total, including any explanation. Transport failures belong to the caller. */
export async function checkSameMove(candidates: readonly SameMoveCandidate[], analyse: SameMoveSearch): Promise<SameMove | undefined> {
  let remaining = LIMIT;
  async function search(at: SameMoveStart | undefined): Promise<Candidate[]> {
    if (!at || !remaining) return [];
    remaining--;
    const position = fen(at);
    const analysis = await analyse(position);
    if (analysis.fen !== position || !Number.isInteger(analysis.depth) || analysis.depth < 1 || !analysis.lines.length) return [];
    if (analysis.lines.some(l => l.depth !== analysis.depth || !Number.isFinite(l.score.cp ?? l.score.mate))) return [];
    const lines = candidatesFrom(analysis);
    // Dropping an illegal line would promote the next one. A bare Engine search
    // can also miss that a fallback ends the game by repetition.
    if (lines.length !== analysis.lines.length || lines.some(l => !advance(at, l.uci))) return [];
    return lines;
  }

  for (const c of candidates) {
    if (remaining < 4) break;
    const { actual: a, alternative: b, played, answer } = c;
    const choices = await search(b);
    const best = choices[0]?.score.cp;
    const recorded = choices.find(m => m.uci === played)?.score.cp;
    const other = choices.find(m => m.uci === answer);
    if (best === undefined || Math.abs(best) > 250 || recorded === undefined || !sound(best, recorded)) continue;
    if (other && (other.score.cp === undefined || !costly(recorded, other.score.cp))) continue;
    // Searching each child, even for listed moves, avoids counting the root search twice.
    const onActual = advance(a, answer);
    const onAlternative = advance(b, answer);
    if (!onActual || !onAlternative) continue;
    const opposite = await search(onAlternative);
    const bs = opposite[0]?.score.cp;
    if (bs === undefined || !costly(best, -bs)) continue;
    const afterPlayed = await search(advance(b, played));
    const bt = afterPlayed[0]?.score.cp;
    if (bt === undefined || !sound(best, -bt) || !costly(-bt, -bs)) continue;
    const afterAnswer = await search(onActual);
    const as = afterAnswer[0]?.score.cp;
    const at = c.replies[0]?.score.cp;
    if (as === undefined || at === undefined || !sound(c.best, -as) || !costly(-as, -at)) continue;
    const actual = branch(a, answer, played, example(a, [played, ...c.replies[0]!.pv]));
    const alternative = branch(b, played, answer, example(b, [answer, ...opposite[0]!.pv]));
    if (actual.line.length < 2 || alternative.line.length < 2) continue;
    // Prefer a reply we can try on both boards. Otherwise an immediate
    // capture available on just one board can explain the difference.
    const tryAnswer = () => witness(actual, alternative, 'alternative', afterAnswer, opposite, c.best - best, search);
    const tryPlayed = () => witness(alternative, actual, 'actual', afterPlayed, c.replies, best - c.best, search);
    const shared = same(onActual, onAlternative, opposite[0]!.uci);
    const proof = shared ? await tryAnswer() ?? await tryPlayed() : await tryPlayed() ?? await tryAnswer();
    return { ply: c.ply, side: c.side, played, answer, actual, alternative, ...(proof ? { witness: proof } : {}) };
  }
}

// Public Lichess game (CC0), Black to decide on move 10 after White played a4.
// Only the common parent and legal variations are needed offline. Tests replay
// the comparison and the extra boards with the desktop Engine.
const PARENT = 'r2qk2r/bpp2ppp/p1np1n2/4p1B1/1PP1P3/2P2N1P/P4PP1/RN1QK2R w KQkq - 1 10';
const TAKE = 'a7f2';
const QUIET = 'h7h6';
const FORK = [TAKE, 'e1f2', 'f6e4'];
const ESCAPE = ['f2g1', 'e4g5'];

function sample(opponent: string, preferred: string, other: string, moves: string[]): SameMoveBranch {
  const [first, ...line] = playLine(PARENT, [opponent, ...moves]);
  if (!first || line.length !== moves.length) throw new Error('Invalid comparison line');
  return branch({ startFen: PARENT, moves: [first] }, preferred, other, line);
}

export function sameMoveExample(): SameMove {
  const actual = sample('a2a4', TAKE, QUIET, [QUIET, 'g5f6', 'd8f6']);
  const alternative = sample('b1d2', QUIET, TAKE, [...FORK, 'd2e4']);
  const parallel = playLine(actual.opponent.fenAfter, [...FORK, ...ESCAPE]).slice(FORK.length);
  return { ply: 2, side: 'black', played: QUIET, answer: TAKE, actual, alternative,
    witness: { shared: [...FORK], branch: 'alternative', resource: alternative.line[3]!, square: 'e4', parallel } };
}

/** All three examples follow the same bishop capture, even on the board where it works. */
export function sameMoveTests(): SameMoveBranch[] {
  return [
    sample('d1e2', QUIET, TAKE, [...FORK, 'e2e4']),
    sample('a2a3', TAKE, QUIET, [...FORK, ...ESCAPE]),
    sample('b4b5', 'c6b8', TAKE, [TAKE, 'e1e2', 'f2g3', 'b5c6']),
  ];
}

export function sameMoveDeclined(refusal: 'e1e2' | 'e1f1' = 'e1e2'): PlayedMove[] {
  return sample('a2a4', TAKE, QUIET, [TAKE, refusal, 'f2g3']).line;
}

export function sameMoveRefusal(): PlayedMove[] {
  return sample('b4b5', 'c6b8', TAKE, [TAKE, 'e1f1', 'f2g3', 'b5c6']).line;
}
