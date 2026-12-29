// The openings a Player gets in their own games, to play again against the Engine. The game starts at
// move 1 and the opponent heads for the opening: where the Player's own opponents have been before, it
// answers as they did, as often as they did. Starting on a position halfway would need a rule for where,
// and the Player would not play the moves that get there.
import { positionKey, type Side } from './chess.ts';
import { drawMove } from './opponent.ts';

/** How often the Player's opponents gave each answer (UCI), by the position (`positionKey`) they gave it in. */
export type Replies = Record<string, Record<string, number>>;

export interface OwnOpening {
  /** The opening without its variation, such as "Sicilian Defense". */
  name: string;
  side: Side;
  games: number;
  /** The moves (UCI) more than half of those games began with, to know it by. */
  moves: string[];
  replies: Replies;
}

/** Somebody the Player knows, to play a game against their first moves: made from their public games, which aren't kept. */
export interface Somebody {
  /** The username, as the site writes it. */
  name: string;
  /** Their rating on the opponents' scale. */
  rating: number;
  games: number;
  /** What they play with each colour, by position. */
  plays: Record<Side, Replies>;
}

/** What the Player's opponents played in `fen`, drawn as often as they did; undefined once the game has left theirs. */
export function theirReply(replies: Replies | undefined, fen: string, random: number): string | undefined {
  const known = replies?.[positionKey(fen)];
  return known && drawMove(new Map(Object.entries(known).sort((a, b) => b[1] - a[1])), 1, random);
}
