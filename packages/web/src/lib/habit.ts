// The one habit the app asks for, the same for every Player below 1400: look at what the opponent can
// take, anywhere on the board, before letting go of a piece (ADR 0034). It is asked before an Engine Game and counted after a
// game. Never a word on better or worse: that takes more than a hundred games.
import { RATING_FOR_LEVEL } from '@chess-coach/shared/opponent';
import type { PlayerLevel } from '@chess-coach/shared/protocol';

export const HABIT = 'Before you let go of a piece: what can they take, anywhere on the board?';

/** Whether the Player is asked, by their rating on the opponents' scale, or else by the level they chose. */
export const practisesHabit = (rating: number | null, level: PlayerLevel): boolean => (rating ?? RATING_FOR_LEVEL[level]) < 1400;

/**
 * How many of the Player's Mistakes and Blunders left something to take: of the whole game's, or of
 * the ones `listed` right above. Silent when it is none: some are missed (ADR 0034).
 */
export function habitCount(left: number, mistakes: number, listed = false): string {
  if (!left) return '';
  if (mistakes === 1) return listed ? 'It left something to take.' : 'Your mistake left something to take.';
  const those = left < mistakes ? `${left} of ${listed ? 'these' : 'your'} ${mistakes}` : `${left === 2 ? 'Both' : `All ${left}`}${listed ? '' : ' of your'}`;
  return `${those}${listed ? '' : ' mistakes'} left something to take.`;
}
