// Move Grades from winning chances, the way Lichess judges moves.
// A move's rank among the Engine's candidates never enters the grade.
import type { Ending } from './chess.ts';
import type { Score } from './engine.ts';

export const MOVE_GRADES = ['Best', 'Good', 'Inaccuracy', 'Mistake', 'Blunder'] as const;
export type MoveGrade = (typeof MOVE_GRADES)[number];
/** How a sentence says a Move Grade: "g4 was a mistake", never "g4 is graded Mistake". */
export const GRADE_WORDS: Record<MoveGrade, string> = { Best: 'the best move', Good: 'a good move', Inaccuracy: 'an inaccuracy', Mistake: 'a mistake', Blunder: 'a blunder' };

/** Lichess's thresholds on winning chance lost (winning chances run from -1 to 1). */
export const GRADE_THRESHOLDS = { Inaccuracy: 0.1, Mistake: 0.2, Blunder: 0.3 } as const;

/**
 * The material floor: a move that gives up this many centipawns or more against the best move is
 * at least a Mistake, even when the game is already decided and the winning chance barely moves.
 * Lichess's formula alone would call hanging a piece a queen down Good.
 * A move after which the Engine still reports a forced mate gives nothing away, however much
 * later the mate comes, so the floor leaves it to the formula, as Lichess does. So does one played
 * when the Engine already mates its side whatever it plays. A mate beyond the
 * Engine's depth reads as a big centipawn score, and the floor still applies.
 * Missing a mate in up to `NEAR_MATE` counts as giving up material. A longer one counts as ten pawns: one
 * search sees it and the next doesn't, so the same move was a Mistake after the game and Good in its Review.
 */
export const MATERIAL_FLOOR_CP = 300;
const NEAR_MATE = 3;

const MULTIPLIER = -0.00368208;
const CP_CEILING = 1000;

/** Centipawns for a score, with mates mapped the way Lichess does. */
export function scoreToCp(score: Score): number {
  if (score.mate !== undefined) {
    if (score.mate === 0) return -2100;
    return (21 - Math.min(10, Math.abs(score.mate))) * 100 * Math.sign(score.mate);
  }
  return score.cp;
}

/** Winning chances in [-1, 1] for the side whose point of view the score is from. */
export function winningChances(score: Score): number {
  const cp = Math.max(-CP_CEILING, Math.min(CP_CEILING, scoreToCp(score)));
  return 2 / (1 + Math.exp(MULTIPLIER * cp)) - 1;
}

export function negateScore(score: Score): Score {
  return score.mate !== undefined ? { mate: -score.mate } : { cp: -score.cp };
}

export interface GradeInput {
  /** Score of the Engine's best move, from the mover's point of view. */
  best: Score;
  /** Score after the played move, from the mover's point of view. */
  played: Score;
  /** Whether the played move is the Engine's top move. */
  isTopMove: boolean;
  /**
   * Whether the played move gives checkmate, decided from the board after it. Never from a mate
   * count: a score of mate in one after a quiet move can be a mate the opponent still has a move
   * to wait for.
   */
  givesMate: boolean;
  /**
   * The ending it leads to. A queen or a rook against a lone king is won from everywhere, so while the
   * Engine sees no mate yet and still scores it as winning, a slower way gives nothing away: a deeper
   * search only starts to see the end after some moves. With only pawns left no piece can be given
   * away: the score jumps with how soon a pawn becomes a queen, and called it a Mistake to take a new queen.
   */
  ending: Ending | undefined;
}

export interface GradeResult {
  grade: MoveGrade;
  /** Winning chance given up compared with the best move, never negative. */
  winLoss: number;
}

export function gradeMove(input: GradeInput): GradeResult {
  const winLoss = Math.max(0, winningChances(input.best) - winningChances(input.played));
  // A move that gives checkmate ends the game: nothing is better, whichever mate the Engine lists first.
  if (input.isTopMove || input.givesMate) return { grade: 'Best', winLoss: 0 };
  if (input.ending === 'queen or rook' && input.best.mate === undefined && scoreToCp(input.played) >= MATERIAL_FLOOR_CP) return { grade: 'Good', winLoss: 0 };
  if (winLoss >= GRADE_THRESHOLDS.Blunder) return { grade: 'Blunder', winLoss };
  if (winLoss >= GRADE_THRESHOLDS.Mistake) return { grade: 'Mistake', winLoss };
  const stillMates = input.played.mate !== undefined && input.played.mate > 0;
  // Mated whatever they play: a quicker mate gives no material away.
  const matedAnyway = input.best.mate !== undefined && input.best.mate < 0;
  // But the move after which the other side mates at once isn't "Good" where another one holds on.
  if (matedAnyway && input.played.mate === -1 && input.best.mate !== -1) return { grade: 'Inaccuracy', winLoss };
  const had = (input.best.mate ?? 0) > NEAR_MATE ? CP_CEILING : scoreToCp(input.best);
  if (!stillMates && !matedAnyway && input.ending !== 'pawns' && had - scoreToCp(input.played) >= MATERIAL_FLOOR_CP) return { grade: 'Mistake', winLoss };
  if (winLoss >= GRADE_THRESHOLDS.Inaccuracy) return { grade: 'Inaccuracy', winLoss };
  return { grade: 'Good', winLoss };
}

/** Formats a score from the side to move as "+0.45" or "M3" / "-M2". */
export function formatScore(score: Score): string {
  if (score.mate !== undefined) return score.mate >= 0 ? `M${score.mate}` : `-M${-score.mate}`;
  const pawns = score.cp / 100;
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(2)}`;
}

/**
 * Whether a move leaves its side about where it stood `before` the other side's last move: then it
 * only misses a chance which that move had just given. Never one that lets itself be mated.
 */
export function onlyMissesAChance(before: Score, played: Score): boolean {
  return !(played.mate !== undefined && played.mate < 0) && winningChances(before) - winningChances(played) <= GRADE_THRESHOLDS.Inaccuracy;
}

export function isBadGrade(grade: MoveGrade): boolean {
  return grade === 'Mistake' || grade === 'Blunder';
}

/** Sound enough to recommend. An Inaccuracy is neither a Mistake nor a sound move. */
export function isSoundGrade(grade: MoveGrade): boolean {
  return grade === 'Best' || grade === 'Good';
}

export type Standing = 'winning' | 'better' | 'level' | 'worse' | 'losing';

/** Winning chances from -1 to 1: half a pawn up is better, about three pawns is winning. */
export function standing(chances: number): Standing {
  const size = Math.abs(chances);
  if (size < 0.092) return 'level';
  return chances > 0 ? (size < 0.5 ? 'better' : 'winning') : size < 0.5 ? 'worse' : 'losing';
}
