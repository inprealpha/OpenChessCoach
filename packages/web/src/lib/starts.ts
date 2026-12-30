// Where the button under a Coach's answer leads, and what it says.
import { SIDE_NAMES } from '@chess-coach/shared/chess';
import type { Start } from '@chess-coach/shared/coach/types';
import { playOnLink } from './play-on.ts';
import { SAFE_MOVES } from './puzzle-sets.ts';

/** A second chance at this position; where its game is named, that game's story comes after it, and otherwise the day's other positions. */
export const chanceLink = (position: string, gameId?: number): string =>
  `#/second-chances?${gameId === undefined ? '' : `game=${gameId}&`}position=${encodeURIComponent(position)}`;

/** Has the Coach make a plan at once, for the Player to keep or not. */
export const MAKE_PLAN = '#/profile?ask=plan';

export function startLink(start: Start): { text: string; href: string } {
  switch (start.kind) {
    case 'again': return { text: 'Play this position again', href: chanceLink(start.position) };
    case 'chances': return start.gameId === undefined ? { text: 'Try your second chances', href: '#/second-chances' }
      : { text: 'Try this game’s second chances', href: `#/second-chances?game=${start.gameId}` };
    case 'safe-moves': return { text: `Practise ${SAFE_MOVES.name}`, href: `#/puzzles/${SAFE_MOVES.id}` };
    case 'puzzles': return { text: `${start.name} Puzzles`, href: `#/puzzles/${start.id}` };
    case 'lesson': return { text: `Lesson: ${start.name}`, href: `#/lesson/${start.id}` };
    case 'review': return { text: 'Open the game', href: `#/review/${start.gameId}?view=score` };
    case 'game': return { text: 'Play a game', href: '#/engine-game' };
    case 'somebody': return { text: 'Play somebody you know', href: '#/engine-game?somebody=1' };
    case 'got-away': return start.gameId === undefined ? { text: 'Win a game that got away', href: '#/engine-game?got-away=1' }
      : { text: 'Win this game after all', href: `#/engine-game?got-away=1&game=${start.gameId}` };
    case 'opening': return { text: `Play the ${start.name} with ${SIDE_NAMES[start.side]}`, href: `#/engine-game?${new URLSearchParams({ opening: start.name, side: start.side }).toString()}` };
    case 'from-here': return { text: `Play on from here as ${SIDE_NAMES[start.side]}`, href: playOnLink(start, start.side, 'shown') };
  }
}
