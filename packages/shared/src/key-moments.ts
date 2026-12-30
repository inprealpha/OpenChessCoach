// Picks the key moments of a graded game for a Review, at most five, and the moves that
// stood out on both sides for the Review's overview.
import type { GradedMove } from './analysis.ts';
import { endingOf, moveLabel, outcomeOf, playUci, type Side } from './chess.ts';
import { GRADE_THRESHOLDS, gradeMove, isBadGrade, isSoundGrade, winningChances } from './grader.ts';
import type { KeyMoment } from './protocol.ts';
import { evaluationOf } from './winning-chances.ts';

export const MAX_KEY_MOMENTS = 5;
/** Winning chances beyond this mean the game was already decided. */
export const DECIDED = 0.9;

/** Every sound alternative the Engine looked at, best first. A high rank alone needn't mean a good move. */
export function soundOptions(move: GradedMove): GradedMove['candidates'] {
  const best = move.candidates[0];
  if (!best) return [];
  return move.candidates.filter((c) => {
    if (c.uci === move.uci) return false;
    const played = playUci(move.fenBefore, c.uci);
    if (!played) return false;
    const givesMate = outcomeOf(played.fenAfter)?.reason === 'checkmate';
    return isSoundGrade(gradeMove({ best: best.score, played: c.score, isTopMove: c.uci === best.uci, givesMate, ending: endingOf(played.fenAfter) }).grade);
  });
}

/** The ones a screen names: at most three. What the app accepts is `soundOptions`. */
export function betterOptions(move: GradedMove): KeyMoment['betterOptions'] {
  return soundOptions(move)
    .slice(0, 3)
    // Evaluations are always from White's point of view, even when the Player had Black.
    .map((c) => ({ uci: c.uci, san: c.san, score: evaluationOf(c.score, move.side) }));
}

export function isDecided(move: GradedMove): boolean {
  const best = move.candidates[0];
  if (!best) return true;
  const before = winningChances(best.score);
  const after = winningChances(move.playedScore);
  if (before <= -DECIDED) return true;
  return before >= DECIDED && after >= DECIDED;
}

/**
 * The Player's Mistakes and Blunders that lost the most winning chance, skipping moves played when the
 * game was already decided: in game order, at most five, and none in a game without one. An Inaccuracy
 * keeps its mark in the game's moves but is no key moment: the app has nothing to say about most.
 */
export function pickKeyMoments(moves: readonly GradedMove[], playerSide: Side): GradedMove[] {
  const candidates = moves.filter(
    (m) => m.side === playerSide && isBadGrade(m.grade) && !isDecided(m),
  );
  return [...candidates]
    .sort((a, b) => b.winLoss - a.winLoss || a.ply - b.ply)
    .slice(0, MAX_KEY_MOMENTS)
    .sort((a, b) => a.ply - b.ply);
}

/**
 * Why the Player's other Mistakes and Blunders are no key moments; undefined without any. It stands under the last key
 * moment, where "your other Mistakes cost less" was read as those of the other key moments too, which can have cost more.
 */
export function leftOut(moves: readonly GradedMove[], playerSide: Side, moments: readonly { ply: number }[]): string | undefined {
  const others = moves.filter((m) => m.side === playerSide && isBadGrade(m.grade) && !moments.some((k) => k.ply === m.ply));
  if (!others.length) return undefined;
  const grade = (['Mistake', 'Blunder'] as const).find((g) => others.every((m) => m.grade === g));
  const named = others.length === 1 ? grade : `${others.length} ${grade ? `${grade}s` : 'Mistakes and Blunders'}`;
  // Never "decided": the game can still have ended the other way, or in a draw.
  const decided = others.filter(isDecided);
  const behind = decided.filter((m) => winningChances(m.playedScore) < 0).length;
  // Without a key moment they were all decided. A key moment can stand far behind too, but never as far.
  if (!moments.length) return `Your ${named} came when ${!behind ? 'you were already far ahead' : behind === decided.length ? 'you were already far behind' : 'one side was already far ahead'}.`;
  const when = `came when ${!behind ? 'you were far ahead and stayed so' : behind === decided.length ? 'you were further behind' : 'one side was far ahead'}`;
  const why = !decided.length ? 'cost less' : decided.length < others.length ? `cost less or ${when}` : when;
  // By its name: "a Mistake that came when you were far ahead", under a Blunder that turned the game, was read as that Blunder.
  const [only] = others;
  return others.length === 1 ? `Not a key moment: ${moveLabel(only!.fenBefore, only!.san)}, a ${named} that ${why}.` : `Not key moments: ${named} that ${why}.`;
}

/** Fewer moves of the Player's than this make a short game, such as one resigned in the opening. */
export const SHORT_GAME = 10;

/**
 * What a Review with no key moment says instead. "A clean game" only where the end of the game counted no
 * Mistake and no Blunder: `takenBack` is how many moves the Player took back when the game stopped for them.
 */
export function noMoments(moves: readonly GradedMove[], playerSide: Side, won: boolean, takenBack = 0): string {
  const back = takenBack ? `You took ${takenBack === 1 ? 'a move' : `${takenBack} moves`} back.` : '';
  const said = [back, leftOut(moves, playerSide, [])].filter(Boolean);
  if (said.length) return `No key moment to walk through. ${said.join(' ')}`;
  if (won) return 'A clean game: no mistake or blunder from you.';
  if (moves.filter((m) => m.side === playerSide).length < SHORT_GAME) return 'A short game, with no key moment to walk through.';
  return 'You made no mistake or blunder, so there is no key moment to walk through.';
}

/** The most standout moves a Review's overview is told about. */
export const MAX_STANDOUTS = 8;

/** A move that stood out in a game, and why: a Mistake or Blunder, or the only good move. */
export interface Standout {
  move: GradedMove;
  /** A Best move where the Engine's next-best move would have given up at least a Mistake's worth. */
  only: boolean;
}

/**
 * The winning chance the Engine's next-best move would have given up in the move's position, when
 * the move played is the Engine's best and the Engine listed another; 0 otherwise.
 */
function onlyMoveGap(move: GradedMove): number {
  const [best, next] = move.candidates;
  if (!best || !next || move.grade !== 'Best' || best.uci !== move.uci) return 0;
  return Math.max(0, winningChances(best.score) - winningChances(next.score));
}

/** A clean win can still have one hard decision worth trying. Require a
 * forced mate and a real alternative that gives it up, not a routine take-back. */
export function winningDecision(moves: readonly GradedMove[], side: Side): GradedMove | undefined {
  return moves.find((m, i) => m.side === side && m.uci === m.candidates[0]?.uci && (m.candidates[0].score.mate ?? 0) > 1 &&
    onlyMoveGap(m) >= GRADE_THRESHOLDS.Mistake && !isRecapture(m, moves[i - 1]));
}

/** Takes back a piece just taken on the same square: the natural move, however much the others lose. */
function isRecapture(move: GradedMove, previous: GradedMove | undefined): boolean {
  return Boolean(previous && previous.san.includes('x') && move.san.includes('x') && previous.uci.slice(2, 4) === move.uci.slice(2, 4));
}

/**
 * The moves that stood out on both sides, from the Engine's facts alone: every Mistake
 * and Blunder, and every Best move where every other move the Engine listed was much worse (a
 * Mistake's worth of winning chance or more), skipping recaptures and moves played once the game
 * was decided, and the moves at `except` (the key moments, which a Review already lists). At most
 * `MAX_STANDOUTS`, the costliest errors and the widest gaps first, returned in game order. There is
 * no Move Grade above Best: an only move is still graded Best.
 */
export function pickStandouts(moves: readonly GradedMove[], except: ReadonlySet<number> = new Set()): Standout[] {
  const out: { standout: Standout; weight: number }[] = [];
  for (const [i, move] of moves.entries()) {
    if (isDecided(move) || except.has(move.ply)) continue;
    if (isBadGrade(move.grade)) out.push({ standout: { move, only: false }, weight: move.winLoss });
    else {
      const gap = onlyMoveGap(move);
      if (gap >= GRADE_THRESHOLDS.Mistake && !isRecapture(move, moves[i - 1])) out.push({ standout: { move, only: true }, weight: gap });
    }
  }
  return out
    .sort((a, b) => b.weight - a.weight || a.standout.move.ply - b.standout.move.ply)
    .slice(0, MAX_STANDOUTS)
    .map((o) => o.standout)
    .sort((a, b) => a.move.ply - b.move.ply);
}

/** A key moment as the Engine alone gives it: the Coach's words come later, or never. */
export function momentOf(m: GradedMove): KeyMoment {
  return {
    ply: m.ply, san: m.san, uci: m.uci, grade: m.grade, fenBefore: m.fenBefore,
    betterOptions: betterOptions(m), explanation: '', arrows: [],
  };
}
