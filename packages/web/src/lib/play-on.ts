// Playing on from a position of the Player's own game, such as a second chance they just solved: the link
// carries the game up to there, so it works after a reload and with the desktop away.
import { INITIAL_FEN, isValidFen, outcomeOfLine, playLine, turnOf, type Side } from '@chess-coach/shared/chess';
import type { Score } from '@chess-coach/shared/engine';
import type { LetGo } from '@chess-coach/shared/protocol';
import { MATERIAL_FLOOR_CP, scoreToCp, standing, winningChances } from '@chess-coach/shared/grader';

/** How the game got to the position: the start it was played from and its moves (UCI). */
export interface PlayedBefore {
  startFen: string;
  moves: string[];
  /** The Player's own game on the desktop that it comes from, which they go back to once this one is over. */
  id?: number;
}

type Because = 'resigned' | 'shown' | 'mistake';

export interface PlayOnFrom extends PlayedBefore {
  /** The position to play from. */
  fen: string;
  side: Side;
  /** Why: they resigned there, the Coach put it on the board, or they went wrong there in the game and now didn't. Without one they are winning. */
  because?: Because;
  /** The opponent of a game that was as good as won there and got away. */
  against?: string;
}

/**
 * Whether a position is worth winning again: a piece or more ahead, the Grader's material floor, but
 * not a mate so close that nothing is left to play. `score` is from the Player's side.
 */
export function worthPlayingOn(score: Score): boolean {
  return score.mate !== undefined ? score.mate > 3 : scoreToCp(score) >= MATERIAL_FLOOR_CP;
}

/**
 * Whether a game that went wrong at this move is worth taking up again from there: the Player isn't behind.
 * That was so before the costliest mistake in 8 of 10 real games, and `worthPlayingOn` in 1 of 3.
 */
export function stillOpen(score: Score): boolean {
  return score.mate === undefined && !['worse', 'losing'].includes(standing(winningChances(score)));
}

/** The position a game's moves lead to, or undefined when they can't all be played or the game is over there. */
export function positionAfter({ startFen, moves }: PlayedBefore): string | undefined {
  if (!isValidFen(startFen)) return undefined;
  const played = playLine(startFen, moves);
  return played.length === moves.length && !outcomeOfLine(startFen, played) ? (played.at(-1)?.fenAfter ?? startFen) : undefined;
}

/** To win a game after all that got away. */
export const winItLink = (g: LetGo): string => `${playOnLink({ ...g, id: g.gameId }, g.side)}&${new URLSearchParams({ against: g.opponent }).toString()}`;

export function playOnLink({ startFen, moves, id }: PlayedBefore, side: Side, because?: Because): string {
  return `#/engine-game?${new URLSearchParams({ side, moves: moves.join(' '), ...(startFen === INITIAL_FEN ? {} : { fen: startFen }), ...(because ? { because } : {}), ...(id ? { game: String(id) } : {}) }).toString()}`;
}

/** What a link asks to play on from; undefined for the plain Engine Game, or a link that doesn't hold up. */
export function playOnFrom(query: Record<string, string>): PlayOnFrom | undefined {
  const { side, moves, because, against, game, fen: startFen = INITIAL_FEN } = query;
  if ((side !== 'white' && side !== 'black') || (!moves && startFen === INITIAL_FEN)) return undefined;
  const before = { startFen, moves: moves ? moves.split(' ') : [], ...(Number(game) > 0 ? { id: Number(game) } : {}) };
  const fen = positionAfter(before);
  return fen ? { ...before, fen, side, ...(because === 'resigned' || because === 'shown' || because === 'mistake' ? { because } : {}), ...(against ? { against } : {}) } : undefined;
}

/** The Player's own opening that a link asks to practise. */
export const openingAsked = ({ opening, side }: Record<string, string>): { name: string; side: Side } | undefined =>
  (opening && (side === 'white' || side === 'black') ? { name: opening, side } : undefined);

/** Whose move it is there. */
export const playerFirst = (from: PlayOnFrom): boolean => turnOf(from.fen) === from.side;
