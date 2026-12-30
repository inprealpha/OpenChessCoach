// The opponents of an Engine Game, by `EngineGameRecord.strength`: a rating on the Lichess blitz scale
// (400 to 2000), or 4, the Engine at full strength. A rated opponent plays Maia-3's guesses at what
// people of that rating play; where neither this device nor the desktop has Maia-3, Stockfish plays at
// the settings below.
// How both were measured against real games: docs/research/human-opponent.md.
import type { Side } from './chess.ts';
import { ENGINE_LEVEL_NAMES } from './protocol.ts';
import { ratingOn, type RatingScale } from './rating-scale.ts';

export const OPPONENT_RATINGS = [400, 600, 800, 1000, 1200, 1400, 1600, 1800, 2000] as const;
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
  400: { skill: 0, depth: 4, slip: 0.36 },
  600: { skill: 0, depth: 4, slip: 0.135 },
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

/** "about 1400" in the numbers the Player knows, "Strong", or undefined for a number no opponent has. */
export function opponentName(strength: number, scale: RatingScale): string | undefined {
  return isRatedOpponent(strength) ? ratingOn(scale, strength) : ENGINE_LEVEL_NAMES[strength];
}

/** What stands in for the rating of a Player who has none, by the level they chose. */
export const RATING_FOR_LEVEL = { beginner: 800, casual: 1200, club: 1600 } as const;

/** The opponent nearest to a rating. */
export function nearestOpponent(rating: number): number {
  return OPPONENT_RATINGS.reduce((best, r) => (Math.abs(r - rating) < Math.abs(best - rating) ? r : best));
}

/** The opponent to offer (player-level.ts). */
export interface NextOpponent {
  strength: number;
  /** The one in the last game, when it is another. */
  from?: number;
}

/** Why the opponent isn't the last one again, or undefined when it is. */
export function whyNextOpponent({ strength, from }: NextOpponent, scale: RatingScale): string | undefined {
  const name = (s: number) => ratingOn(scale, s).replace('about ', '');
  const [first = '', ...rest] = name(strength);
  return from ? `${first.toUpperCase()}${rest.join('')} should be a more even game for you than ${name(from)}.` : undefined;
}

/** How a game went for the Player: won, drawn or lost. */
export function scoreFor(side: Side, result: string): 1 | 0 | -1 {
  return result === '1/2-1/2' ? 0 : (result === '1-0') === (side === 'white') ? 1 : -1;
}

/**
 * How closely the opponent keeps to the likelier moves. Drawn as they come (1), Maia-3's moves match
 * real players' up to about 1300; above that they give away a little too much, and 0.8 matches at 1900.
 */
export function temperature(rating: number): number {
  return Math.min(1, Math.max(0.8, 1 - (rating - 1300) / 3000));
}

/** Draws a move by its chance; `random` is in [0, 1). */
export function drawMove(chances: ReadonlyMap<string, number>, temperature: number, random: number): string | undefined {
  const weights = [...chances].map(([uci, p]) => [uci, p ** (1 / temperature)] as const);
  let left = random * weights.reduce((sum, [, w]) => sum + w, 0);
  for (const [uci, w] of weights) if ((left -= w) < 0) return uci;
  return weights[0]?.[0];
}

/**
 * How strong a rated opponent is beside the Player. Not the Player's rating on the opponents' scale: "You are about 864
 * there" was no help to somebody who knows themselves as a 580.
 */
export function besideYou(rating: number, strength: number): string {
  const over = strength - rating;
  // Half the step between two opponents: the one nearest to the Player is about as strong.
  if (Math.abs(over) <= 100) return 'About as strong as you.';
  return `${Math.abs(over) < 300 ? 'A little' : 'Much'} ${over > 0 ? 'stronger' : 'weaker'} than you.`;
}
