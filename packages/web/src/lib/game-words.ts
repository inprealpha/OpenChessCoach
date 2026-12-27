// How a game in the Player's list is described in words.
import { SIDE_NAMES } from '@chess-coach/shared/chess';
import type { NamedGame } from '@chess-coach/shared/coach/types';
import type { GameSummary } from '@chess-coach/shared/protocol';

/** Where a move of a game is looked at: its Review, made now where there is none. */
export const gameAt = ({ gameId, ply }: Pick<NamedGame, 'gameId' | 'ply'>): string => `#/review/${gameId}?view=score&start=1&ply=${ply}`;

/** A Coach's answer in pieces, with the games it names in their places. */
export function withGames(text: string, games: readonly NamedGame[] = []): { text: string; game?: NamedGame }[] {
  let rest = text;
  const pieces = games.flatMap((game) => {
    const at = rest.indexOf(game.text);
    const before = rest.slice(0, at);
    rest = rest.slice(at + game.text.length);
    return [{ text: before }, { text: game.text, game }];
  });
  return [...pieces, { text: rest }];
}

export const RESULT: Record<string, string> = { '1-0': 'White won', '0-1': 'Black won', '1/2-1/2': 'Draw' };

/** The Player's result and side, such as "Lost with White"; the sample's result as it stands. */
export function outcome(g: GameSummary): string {
  // The Player didn't play the sample game, so it is neither won nor lost by them.
  if (g.source === 'sample') return RESULT[g.result] ?? g.result;
  const as = `with ${SIDE_NAMES[g.playerSide]}`;
  if (g.result === '1/2-1/2') return `Drew ${as}`;
  if (g.result !== '1-0' && g.result !== '0-1') return g.result;
  return `${(g.result === '1-0') === (g.playerSide === 'white') ? 'Won' : 'Lost'} ${as}`;
}
