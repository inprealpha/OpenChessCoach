// A plan is a question about one legal line. The Player supplies both sides.
// A stronger reply can spoil a plan even when the Player found the Engine's
// first reply. Keep that decision separate from how the first move grades.
import { candidatesFrom, gradeFromAnalyses, type Candidate, type GradedMove } from './analysis.ts';
import { legalMoves, outcomeOfLine, playUci, type PlayedMove } from './chess.ts';
import type { Analysis } from './engine.ts';
import { isBadGrade } from './grader.ts';

/** Three turns each. A test needs at most one search per position, including the end. */
export const MAX_PLAN = 6;

export interface PlanStart {
  startFen: string;
  /** History up to the position being tested. Needed for repetition. */
  moves: readonly PlayedMove[];
}

export function positionAt(start: PlanStart): string {
  return start.moves.at(-1)?.fenAfter ?? start.startFen;
}

export type Search = (fen: string) => Promise<Analysis>;

export interface Challenge {
  /** Change a reply, look one move further or improve an earlier move of your own. */
  kind: 'reply' | 'further' | 'repair';
  /** Index of the decision in the plan, zero based. */
  index: number;
  before: Analysis;
  best: Candidate;
}

export interface PlanTest {
  /** Through the first weak reply. Later moves depend on getting that reply. */
  checked: GradedMove[];
  challenge?: Challenge;
}

function follow(start: PlanStart, ucis: readonly string[]): PlayedMove[] {
  let fen = positionAt(start);
  const line: PlayedMove[] = [];
  for (const uci of ucis) {
    if (outcomeOfLine(start.startFen, [...start.moves, ...line])) throw new Error('The game is already over.');
    const m = playUci(fen, uci);
    if (!m) throw new Error('That move is not legal here.');
    line.push(m);
    fen = m.fenAfter;
  }
  return line;
}

/**
 * Reuse the analysis at the decision, including for a different move the Player
 * tries there. Only a move outside the searched lines can need another search.
 */
export async function checkChoice(at: PlanStart, before: Analysis, uci: string, search: Search): Promise<GradedMove> {
  const [m] = follow(at, [uci]);
  if (!m || before.fen !== m.fenBefore) throw new Error('The position changed.');
  const known = before.lines.some((l) => l.pv[0] === m.uci) || outcomeOfLine(at.startFen, [...at.moves, m]);
  const after = known ? undefined : await search(m.fenAfter);
  return gradeFromAnalyses(at.moves.length + 1, m.uci, before, after, at);
}

export async function testPlan(start: PlanStart, ucis: readonly string[], search: Search): Promise<PlanTest> {
  if (!ucis.length || ucis.length > MAX_PLAN) throw new Error('Play one to six moves.');
  const line = follow(start, ucis);
  const checked: GradedMove[] = [];
  // An out-of-list move can ask for the following board before the next
  // decision does. The two must use the very same search.
  let latest: Analysis | undefined;
  async function once(fen: string): Promise<Analysis> {
    if (latest?.fen !== fen) latest = await search(fen);
    return latest;
  }

  let repair: Challenge | undefined;
  const at = { startFen: start.startFen, moves: [...start.moves] };
  for (const [index, m] of line.entries()) {
    const before = await once(m.fenBefore);
    const decision = await checkChoice(at, before, m.uci, once);
    checked.push(decision);
    at.moves.push(m);
    if (!isBadGrade(decision.grade)) continue;
    const best = decision.candidates[0]!;
    if (index % 2) return { checked, challenge: { kind: 'reply', index, before, best } };
    repair ??= { kind: 'repair', index, before, best };
  }

  if (line.length % 2 && !outcomeOfLine(at.startFen, at.moves)) {
    const before = await once(positionAt(at));
    const candidate = candidatesFrom(before)[0];
    if (!candidate) throw new Error('The Engine found no reply.');
    // A threefold repetition can change the order of the candidates.
    const { candidates } = await checkChoice(at, before, candidate.uci, once);
    return { checked, challenge: { kind: 'further', index: line.length, before, best: candidates[0]! } };
  }
  return { checked, challenge: repair };
}

/** One possible continuation. Neither the Engine nor a pasted plan may play past a draw. */
export function continuation(at: PlanStart, pv: readonly string[]): PlayedMove[] {
  const shown: PlayedMove[] = [];
  let fen = positionAt(at);
  for (const uci of pv.slice(0, MAX_PLAN)) {
    if (outcomeOfLine(at.startFen, [...at.moves, ...shown])) break;
    const m = playUci(fen, uci);
    if (!m) break;
    shown.push(m);
    fen = m.fenAfter;
  }
  return shown;
}

/**
 * A short, rule-checked demonstration when a check forces a piece to
 * interpose. The checking piece can take the blocker with check, then
 * make the original capture after a recapture. This is a legal example,
 * never an assertion that either side has to follow the Engine's PV.
 */
export function checkingTrade(at: PlanStart, check: string, immediate: string): PlayedMove[] | undefined {
  const first = playUci(positionAt(at), check);
  if (!first?.san.endsWith('+')) return undefined;
  const moves = legalMoves(first.fenAfter);
  if (moves.length !== 1) return undefined;
  const block = moves[0]!;
  const take = check.slice(2, 4) + block.slice(2, 4);
  const line = continuation(at, [check, block, take]);
  const capture = line[2];
  if (!capture?.san.includes('x') || !capture.san.endsWith('+')) return undefined;
  const recapture = legalMoves(capture.fenAfter).find((m) => m.slice(2, 4) === take.slice(2, 4));
  if (!recapture) return undefined;
  const example = continuation(at, [check, block, take, recapture, immediate]);
  if (example.length === 5 && example.at(-1)?.san.includes('x')) return example;
  return undefined;
}
