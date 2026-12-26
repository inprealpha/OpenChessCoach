// The testing move: among moves that are equally sound, the one players of the opponent's
// level most often answer wrongly. Maia-3 says which answers they play and the Engine says which of
// those are wrong; neither shows it alone. The numbers were measured on public
// Lichess games (docs/research/testing-moves.md).
import type { TriedMove } from './chance-answer.ts';
import type { GradedMove } from './analysis.ts';
import { gradeMove, isSoundGrade, winningChances } from './grader.ts';
import { isDecided } from './key-moments.ts';
import { givesAway } from './material-down.ts';
import type { LinePoint } from './second-chance-why.ts';
import type { Score } from './engine.ts';
import { isQueenOrRookEnding, outcomeOf, playUci, type Side } from './chess.ts';

/** Moves played from memory say little about a choice. */
export const FROM_PLY = 11;
/** The most moves to choose from: the one played and the Engine's best others. */
const CHOICES = 4;
/** Answers rarer than this don't count: the Engine would check many for little. */
export const RARE = 0.03;
/** What the opponent's and the Player's own danger are worth in results, on the scale of winning chances. */
const THEIRS = 0.85;
const MINE = 0.6;
/** How much better the testing move has to work than the next one, in winning chances from 0 to 1. */
const MARGIN = 0.03;
/** How many go wrong after it, at the least, and how many more than after any of the others. */
export const MIN_WRONG = 0.3;
const MIN_MORE = 0.2;
/** The wrong answer shown is one they often play. */
export const MIN_TRAP = 0.1;

export interface SoundMove {
  uci: string;
  san: string;
  score: Score;
}

/** How players of a level answer a move. */
export interface Answers {
  /** The share of them who answer with a Mistake or a Blunder. */
  wrong: number;
  /** What their answers cost on average, in winning chances from 0 to 1. */
  danger: number;
  /** The wrong answer they play most often, and its share. */
  trap?: { uci: string; share: number };
}

export interface TestedMove extends SoundMove, Answers {
  /** What the Player's own next move costs on average, after the likeliest answers. */
  ownDanger: number;
}

/** What a Review asks about one of the Player's own moves, and the answer. */
export interface TestingMove {
  ply: number;
  /** The sound moves to choose from, in no order that says anything. `wrong` is the share who go wrong after it. */
  moves: { uci: string; san: string; wrong: number }[];
  /** The one that is hardest to answer. */
  uci: string;
  /** The wrong answer they play most often, and why it fails. */
  trap: TriedMove;
  /** What the Engine's searches add to why it fails. */
  point: LinePoint;
}

/**
 * The sound moves among a graded move's candidates, with the move played: undefined when there is no choice
 * to talk about, or when one of them gives a piece away. In a game as good as lost that one is as
 * sound as the others by its grade, and nobody would call it a good move. `replies` is the Engine's line after the move played.
 */
export function soundMoves(move: GradedMove, side: Side, replies: readonly string[] = []): SoundMove[] | undefined {
  const best = move.candidates[0];
  if (move.side !== side || move.ply < FROM_PLY || !best || !isSoundGrade(move.grade) || isDecided(move)) return undefined;
  const all: SoundMove[] = move.candidates.map(({ uci, san, score }) => ({ uci, san, score }));
  if (!all.some((c) => c.uci === move.uci)) all.push({ uci: move.uci, san: move.san, score: move.playedScore });
  const sound = all.filter(({ uci, score }) => {
    const after = playUci(move.fenBefore, uci);
    // A move that ends the game has no answer.
    if (!after || outcomeOf(after.fenAfter)) return false;
    return isSoundGrade(gradeMove({ best: best.score, played: score, isTopMove: uci === best.uci, givesMate: false, queenOrRookEnding: isQueenOrRookEnding(after.fenAfter) }).grade);
  });
  const few = [...sound.filter((m) => m.uci !== move.uci).slice(0, CHOICES - 1), ...sound.filter((m) => m.uci === move.uci)];
  const lines = new Map([...move.candidates.map((c) => [c.uci, c.pv.slice(1)] as const), ...(replies.length ? [[move.uci, replies] as const] : [])]);
  if (few.length < 2 || few.some(({ uci }) => givesAway({ ...move, uci }, lines.get(uci) ?? []))) return undefined;
  return few;
}

/** Sums up how players answer a move: each answer's share, and what it costs in winning chances from -1 to 1. */
export function answersOf(replies: readonly { uci: string; share: number; winLoss: number; bad: boolean }[]): Answers {
  const all = replies.reduce((sum, r) => sum + r.share, 0);
  if (!all) return { wrong: 0, danger: 0 };
  const bad = replies.filter((r) => r.bad).sort((a, b) => b.share - a.share);
  return {
    wrong: bad.reduce((sum, r) => sum + r.share, 0) / all,
    danger: replies.reduce((sum, r) => sum + r.share * r.winLoss, 0) / all / 2,
    ...(bad[0] ? { trap: { uci: bad[0].uci, share: bad[0].share } } : {}),
  };
}

/** What a move is worth against people: the Engine's score, plus what they lose, less what the Player does. */
const worth = (m: SoundMove & Answers & { ownDanger?: number }) =>
  (winningChances(m.score) + 1) / 2 + THEIRS * m.danger - MINE * (m.ownDanger ?? 0);

/**
 * The testing move of a position, when one clearly is, and by how much it works better than the next.
 * Without `ownDanger` it says whether one could be, before that is worked out.
 */
export function hardest<T extends SoundMove & Answers & { ownDanger?: number }>(moves: readonly T[]): { move: T; by: number } | undefined {
  const [first, ...rest] = [...moves].sort((a, b) => worth(b) - worth(a));
  if (!first?.trap || !rest.length || first.wrong < MIN_WRONG || first.trap.share < MIN_TRAP) return undefined;
  // "Equally sound" has to hold for the Player too, not only for the Engine.
  if ((first.ownDanger ?? 0) >= first.danger) return undefined;
  const by = worth(first) - worth(rest[0]!);
  return by >= MARGIN && rest.every((m) => first.wrong - m.wrong >= MIN_MORE) ? { move: first, by } : undefined;
}

/**
 * How many in ten go wrong: what happened in real games where Maia-3 and the Engine expected `wrong`.
 * A little more than expected where few do, and a little less where most do.
 */
export function inTen(wrong: number): number {
  return Math.round(10 * (0.09 + 0.81 * wrong));
}
