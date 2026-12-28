// Playing on from a position of the Player's own game, such as a second chance they just solved while
// winning: the link carries the game up to there, so it works after a reload and with the desktop away.
import { INITIAL_FEN, isValidFen, outcomeOfLine, playLine, turnOf, type Side } from '@chess-coach/shared/chess';
import type { Score } from '@chess-coach/shared/engine';
import { MATERIAL_FLOOR_CP, scoreToCp } from '@chess-coach/shared/grader';

/** How the game got to the position: the start it was played from and its moves (UCI). */
export interface PlayedBefore {
  startFen: string;
  moves: string[];
}

export interface PlayOnFrom extends PlayedBefore {
  /** The position to play from. */
  fen: string;
  side: Side;
  /** The Player resigned there: they may stand worse. */
  resigned?: true;
}

/**
 * Whether a position is worth winning again: a piece or more ahead, the Grader's material floor, but
 * not a mate so close that nothing is left to play. `score` is from the Player's side.
 */
export function worthPlayingOn(score: Score): boolean {
  return score.mate !== undefined ? score.mate > 3 : scoreToCp(score) >= MATERIAL_FLOOR_CP;
}

/** The position a game's moves lead to, or undefined when they can't all be played or the game is over there. */
export function positionAfter({ startFen, moves }: PlayedBefore): string | undefined {
  if (!isValidFen(startFen)) return undefined;
  const played = playLine(startFen, moves);
  return played.length === moves.length && !outcomeOfLine(startFen, played) ? (played.at(-1)?.fenAfter ?? startFen) : undefined;
}

export function playOnLink({ startFen, moves }: PlayedBefore, side: Side, resigned = false): string {
  return `#/engine-game?${new URLSearchParams({ side, moves: moves.join(' '), ...(startFen === INITIAL_FEN ? {} : { fen: startFen }), ...(resigned ? { resigned: '1' } : {}) }).toString()}`;
}

/** What a link asks to play on from; undefined for the plain Engine Game, or a link that doesn't hold up. */
export function playOnFrom(query: Record<string, string>): PlayOnFrom | undefined {
  const { side, moves, fen: startFen = INITIAL_FEN } = query;
  if ((side !== 'white' && side !== 'black') || !moves) return undefined;
  const before = { startFen, moves: moves.split(' ') };
  const fen = positionAfter(before);
  return fen ? { ...before, fen, side, ...(query.resigned ? { resigned: true } : {}) } : undefined;
}

/** Whose move it is there. */
export const playerFirst = (from: PlayOnFrom): boolean => turnOf(from.fen) === from.side;
