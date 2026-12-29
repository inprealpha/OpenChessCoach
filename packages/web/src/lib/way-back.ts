// Where the way back in a screen's top line leads: to the screen the Player came from, by its name.
import { parseRoute, type Route } from './route.ts';
import { SAFE_MOVES } from './puzzle-sets.ts';

export interface WayBack {
  href: string;
  text: string;
  label?: string;
  /** How many steps back in the history it is. Without it, the screen was opened directly. */
  steps?: number;
}

const NAMES: Record<string, Pick<WayBack, 'text' | 'label'>> = {
  '': { text: 'Menu', label: 'Main menu' },
  lessons: { text: 'Lessons', label: 'Back to the Lessons' },
  lesson: { text: 'Lesson', label: 'Back to the Lesson' },
  'play-out': { text: 'Play-out', label: 'Back to the play-out' },
  puzzles: { text: 'Puzzles' },
  [SAFE_MOVES.id]: { text: SAFE_MOVES.name },
  // Shorter than its name: a phone's top line holds the name of the screen showing too.
  'second-chances': { text: 'Back', label: 'Back to Second chances' },
  'engine-game': { text: 'Game', label: 'Back to your game' },
  review: { text: 'Review', label: 'Back to Review' },
  games: { text: 'Games' },
  board: { text: 'Board' },
  profile: { text: 'Back', label: 'Back to How you play' },
  settings: { text: 'Settings' },
};

/** The menu has two addresses. Safe moves is listed among the Puzzles, but is a screen of its own. */
function screenOf({ name, params }: Route): string {
  if (name === 'menu') return '';
  // A form once sent, such as a pasted game's, is no place to go back to.
  if (name === 'games' && params[0] && params[0] !== 'import') return `games/${params[0]}`;
  return name === 'puzzles' && params[0] === SAFE_MOVES.id ? SAFE_MOVES.id : name;
}

/**
 * The nearest step of `trail` (`router.trail`) on another screen than `here`: after three Lessons in a row
 * the way back still leads to where the first was opened. `otherwise` is for a screen opened directly.
 */
export function wayBack(here: Route, trail: string[], otherwise: WayBack): WayBack {
  const screen = screenOf(here);
  const at = trail.findIndex((hash) => screenOf(parseRoute(hash)) !== screen);
  const name = at < 0 ? undefined : NAMES[screenOf(parseRoute(trail[at]!))];
  return name ? { href: trail[at]!, ...name, steps: at + 1 } : otherwise;
}
