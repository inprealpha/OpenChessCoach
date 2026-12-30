// Winning Chances: what players of the Player's rating score from a position, as the percentage the
// Player reads. The Move Grades use Lichess's formula for strong players (grader.ts), which says how
// good a move is, not how games between ordinary players end: it was 10 to 15 points off for players around 1000.
// One formatter for every screen and the Coach's brief, so nothing phrases or rounds them
// differently.
import { otherSide, SIDE_NAMES, type Side } from './chess.ts';
import type { Score } from './engine.ts';
import { formatScore, negateScore, scoreToCp, type Standing } from './grader.ts';

/**
 * Measured on whole days of Lichess games between players within 100 points of each other
 * (docs/research/winning-chances.md), from 800 to 2000, in blitz and rapid. The evaluations are this
 * app's Engine's. Lichess's are half as large again from two pawns on, and need other numbers.
 */
const AT_1400 = 3;
const PER_400 = 0.5;
/** Further ahead than this, players score no more. */
const CEILING_CP = 1000;
/** Ratings the formula was checked for. */
const LOWEST = 400;
const HIGHEST = 2400;
/** Right after a move, how much the position it left counts; the rest is the position before it, because the opponent often misses the best reply. */
const AFTER = 0.65;

/** What players of `rating` score from a position, 0 to 1, for the side whose point of view the score is from. */
function expected(score: Score, rating: number): number {
  const steepness = AT_1400 + (PER_400 * (Math.min(HIGHEST, Math.max(LOWEST, rating)) - 1400)) / 400;
  const cp = Math.min(CEILING_CP, Math.max(-CEILING_CP, scoreToCp(score)));
  return 1 / (1 + Math.exp((-steepness * cp) / 1000));
}

export interface Mate {
  /** The side that gives mate. */
  winner: Side;
  /** Moves until mate; 0 when the position is already checkmate. */
  moves: number;
}

export interface ChancesFor {
  /** The Player's rating on Lichess's scale (`PlayerProfile.lichessRating`). */
  rating: number;
  /** The best the mover had before the move just played, from the same point of view as the score. */
  before?: Score | undefined;
}

export interface WinningChances {
  /** The side these Winning Chances are for. */
  side: Side;
  /** 0 to 100, unrounded: what players of this rating score from here with `side`, a draw counting half. */
  percent: number;
  /** The forced mate, when the Engine sees one. */
  mate?: Mate;
  /** The full phrase: "White’s winning chances: 68%", or a mate phrase such as "White mates in 3". */
  text: string;
  /** The compact form for tight spaces: "68%", or the mate phrase. */
  short: string;
  /**
   * The evaluation from White's point of view, as most chess sites show it, whichever side the
   * Winning Chances are for: "+1.40" favours White, "-M3" is Black mating in 3 (#32).
   */
  evaluation: string;
}

/**
 * The word for a number the Player reads: "a lost one" beside 33% was doubted by three of three. `standing` in grader.ts
 * is for strong players, and doesn't count that a mistake is often not punished, which this number does.
 */
export function standingShown({ percent }: Pick<WinningChances, 'percent'>): Standing {
  const shown = Math.round(percent);
  if (shown > 70) return 'winning';
  if (shown < 30) return 'losing';
  return shown >= 55 ? 'better' : shown <= 45 ? 'worse' : 'level';
}

/** "White mates in 3", or "White has checkmated" once the mate is on the board. */
export function matePhrase(mate: Mate): string {
  return mate.moves === 0 ? `${SIDE_NAMES[mate.winner]} has checkmated` : `${SIDE_NAMES[mate.winner]} mates in ${mate.moves}`;
}

/** A score as most chess sites show it: from White's point of view, whoever's `pov` it is from. */
export function evaluationOf(score: Score, pov: Side): string {
  // Checkmate on the board is mate 0 for the mated side, which has no sign to turn round.
  return score.mate === 0 ? (pov === 'white' ? '-M0' : 'M0') : formatScore(pov === 'white' ? score : negateScore(score));
}

/**
 * Winning Chances for `side`, from an Engine score seen from `pov`'s point of view (the side to
 * move for a candidate line, the mover for a played move's score).
 */
export function winningChancesFor(score: Score, pov: Side, side: Side, { rating, before }: ChancesFor): WinningChances {
  const after = score.mate === 0 ? 0 : expected(score, rating);
  const forPov = before && score.mate !== 0 ? AFTER * after + (1 - AFTER) * expected(before, rating) : after;
  const percent = 100 * (side === pov ? forPov : 1 - forPov);
  const evaluation = evaluationOf(score, pov);
  if (score.mate !== undefined) {
    // A positive mate is `pov` giving mate; zero or negative is `pov` getting mated.
    const mate: Mate = score.mate > 0 ? { winner: pov, moves: score.mate } : { winner: otherSide(pov), moves: Math.abs(score.mate) };
    const text = matePhrase(mate);
    return { side, percent, mate, text, short: text, evaluation };
  }
  const short = `${Math.round(percent)}%`;
  return { side, percent, text: `${SIDE_NAMES[side]}’s winning chances: ${short}`, short, evaluation };
}
