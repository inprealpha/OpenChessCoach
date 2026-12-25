// The Player's level, read from their Engine Games: from their own moves and from the results. One
// reading for every Player, whatever the first guess was: their linked rating, or the level they picked.
// How it was chosen and what it is worth: docs/research/level-from-moves.md.
import { nearestOpponent, type NextOpponent } from './opponent.ts';

/** The ratings at which Maia-3 is asked how likely each of the Player's moves is. */
export const READ_AT = [400, 800, 1200, 1800] as const;

export interface LevelGame {
  /** The rating of the opponent. */
  strength: number;
  /** Won, drawn or lost by the Player. */
  score: 1 | 0 | -1;
  /** For each rating in `READ_AT`, the logarithms of the chances of the Player's moves, added up. Missing until Maia-3 has read the game. */
  moves?: readonly number[];
}

/** All that is known about the Player's level. */
export interface LevelRecord {
  /** The first guess, on the Lichess blitz scale. */
  start: number;
  /** Whether that is a rating from Lichess or chess.com, and not the level the Player picked. */
  linked: boolean;
  /** The last finished Engine Games, oldest first. */
  games: readonly LevelGame[];
}

/** Older games say less about how the Player plays now. */
export const LEVEL_GAMES = 20;
/** How far off the first guess usually is. */
const LINKED_OFF = 150;
const PICKED_OFF = 370;
/** Moves of one game aren't independent of each other. */
const MOVES_WEIGHT = 0.6;
/** Some people play moves that look stronger or weaker than their results, in every game: the moves never count for more games than this. */
const MOVES_GAMES = 2;
/** The opponent changes once the level is this far from it, so it doesn't go back and forth. */
const CHANGE_AFTER = 125;
/** Nobody would change more than this after one game, and the games stay about as even. */
const CHANGE_BY = 200;

const LEVELS = Array.from({ length: 91 }, (_, i) => 300 + 20 * i);

/** The curve through the four sums, at `level`. */
const between = (sums: readonly number[], level: number): number =>
  READ_AT.reduce((total, at, i) => total + sums[i]! * READ_AT.reduce((w, other) => (other === at ? w : (w * (level - other)) / (at - other)), 1), 0);

export function readLevel({ start, linked, games }: LevelRecord): number {
  const last = games.slice(-LEVEL_GAMES);
  const read = last.flatMap((g) => (g.moves?.some(Boolean) ? [g.moves] : []));
  const sums = READ_AT.map((_, i) => read.reduce((sum, g) => sum + g[i]!, 0));
  const weight = MOVES_WEIGHT * Math.min(1, MOVES_GAMES / read.length);
  const likely = LEVELS.map((level) => {
    const guess = -(((level - start) / (linked ? LINKED_OFF : PICKED_OFF)) ** 2) / 2;
    const results = last.reduce((sum, { strength, score }) => {
      const win = 1 / (1 + 10 ** ((strength - level) / 400));
      return sum + ((1 + score) / 2) * Math.log(win) + ((1 - score) / 2) * Math.log(1 - win);
    }, 0);
    return guess + results + (read.length ? weight * between(sums, level) : 0);
  });
  const top = Math.max(...likely);
  const chances = likely.map((l) => Math.exp(l - top));
  return Math.round(chances.reduce((sum, c, i) => sum + c * LEVELS[i]!, 0) / chances.reduce((sum, c) => sum + c, 0));
}

/** The opponent to offer: the last one again, or one up to 200 away once the Player's level is well away from it. */
export function offeredOpponent(record: LevelRecord): NextOpponent {
  const last = record.games.at(-1)?.strength;
  if (last === undefined) return { strength: nearestOpponent(record.start) };
  const level = readLevel(record);
  const near = Math.max(last - CHANGE_BY, Math.min(last + CHANGE_BY, level));
  const strength = Math.abs(level - last) > CHANGE_AFTER ? nearestOpponent(near) : last;
  return strength === last ? { strength } : { strength, from: last };
}
