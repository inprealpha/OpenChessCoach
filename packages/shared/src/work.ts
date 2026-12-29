// The one piece of work the Player said yes to. It stands on the main menu until they change it or drop it, with what
// the games since show. The desktop keeps it, counts and writes the words (backend/src/work.ts), with or without a Coach.
import type { Start } from './coach/types.ts';
import { ALONE } from './content/idea-puzzles.ts';
import type { PlayTopic } from './traits.ts';

/**
 * What the Player can work on, short enough for one line of a small phone. Always something to watch in every game: a
 * position they keep getting wrong didn't come back in nine games, so nothing was ever said of it and it was forgotten.
 */
export const WORK: Record<PlayTopic, string> = {
  taken: 'Before each move: what can be taken?',
  time: 'Don’t run out of time',
  'won-games': 'Finish the games you are winning',
  mates: 'Look for a quick mate',
  free: 'Take what is left for you to take',
  'opening-moves': 'Take care in the first ten moves',
  resigning: 'Don’t resign before it is lost',
};

/** What the app has to practise it with; nothing for the rest, which can only be kept in mind. */
export const PRACTISE: Partial<Record<PlayTopic, Start>> = {
  taken: { kind: 'safe-moves' },
  mates: { kind: 'puzzles', id: 'mate-in-two', name: 'Mate in two' },
  free: { kind: 'puzzles', id: ALONE['free-piece'].id, name: ALONE['free-piece'].name },
};

export interface WorkSoFar {
  topic: PlayTopic;
  /** "3 games since: left something in 1." */
  since: string;
  /** "Before that, in 48 of 100 games." Once there is something to compare it with. */
  before?: string;
}
