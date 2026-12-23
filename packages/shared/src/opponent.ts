// The opponents of an Engine Game, by `EngineGameRecord.strength`: a rating on the Lichess blitz scale
// (800 to 2000), or 4, the Engine at full strength. With the desktop in reach a rated opponent plays
// Maia-3's guesses at what people of that rating play; otherwise Stockfish plays at the settings below.
// How both were measured against real games: docs/research/human-opponent.md.
import { ENGINE_LEVEL_NAMES } from './protocol.ts';

export const OPPONENT_RATINGS = [800, 1000, 1200, 1400, 1600, 1800, 2000] as const;
export const FULL_STRENGTH = 4;

/** How Stockfish plays an opponent. */
export interface StockfishLevel {
  /** Stockfish's Skill Level. It picks its move from the search at depth skill + 1, so a deeper one changes little. */
  skill: number;
  depth: number;
  /** The chance of playing any legal move instead: the Skill Level alone starts too strong for most Players. */
  slip: number;
}

/** The settings against which simulated players of each rating score about half. */
const STOCKFISH_BY_RATING: Record<number, StockfishLevel> = {
  800: { skill: 0, depth: 4, slip: 0.06 },
  1000: { skill: 0, depth: 4, slip: 0.02 },
  1200: { skill: 0, depth: 4, slip: 0 },
  1400: { skill: 1, depth: 4, slip: 0.015 },
  1600: { skill: 2, depth: 4, slip: 0.015 },
  1800: { skill: 3, depth: 5, slip: 0.015 },
  2000: { skill: 4, depth: 6, slip: 0.015 },
};

/** The levels before opponents had ratings, for a game still in progress on a device, and full strength. */
const STOCKFISH_BY_LEVEL: Record<number, StockfishLevel> = {
  1: { skill: 0, depth: 4, slip: 0 },
  2: { skill: 5, depth: 6, slip: 0 },
  3: { skill: 12, depth: 9, slip: 0 },
  [FULL_STRENGTH]: { skill: 20, depth: 12, slip: 0 },
};

/** Whether a game's strength is a rating, so the opponent should play like a person. */
export const isRatedOpponent = (strength: number): boolean => (OPPONENT_RATINGS as readonly number[]).includes(strength);

export function stockfishLevel(strength: number): StockfishLevel {
  return STOCKFISH_BY_RATING[strength] ?? STOCKFISH_BY_LEVEL[strength] ?? STOCKFISH_BY_RATING[1200]!;
}

/** "about 1400", "Strong", or undefined for a number no opponent has. */
export function opponentName(strength: number): string | undefined {
  return isRatedOpponent(strength) ? `about ${strength}` : ENGINE_LEVEL_NAMES[strength];
}

/** The opponent nearest to a rating. */
export function nearestOpponent(rating: number): number {
  return OPPONENT_RATINGS.reduce((best, r) => (Math.abs(r - rating) < Math.abs(best - rating) ? r : best));
}
