// The one piece of work the Player said yes to. It stands on the main menu until they change it or drop it, with what
// the games since show. The desktop keeps it, counts and writes the words (backend/src/work.ts), with or without a Coach.
import type { Role } from 'chessops/types';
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

/** What an empty question box asks about it. It names the thing: of "How do I work on that?" all four readers asked what "that" is. */
export const HOW: Record<PlayTopic, string> = {
  taken: 'How do I stop leaving pieces?',
  time: 'How do I keep enough time?',
  'won-games': 'How do I win won games?',
  mates: 'How do I see a quick mate?',
  free: 'How do I see what I can take?',
  'opening-moves': 'How do I start my games better?',
  resigning: 'When should I resign?',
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
  /** `since` says how often they leave something to be taken. */
  counted?: true;
  /** "Clearly less often than before." All that the menu shows: a count that hardly moves is no news, and people stopped looking at it. */
  changed?: string;
  /** Enough games to have shown a change, and none: then the box below asks the Coach what else to do. */
  stuck?: true;
}

/** A move of the Player's that left a piece, for a link to it. */
export interface LeftPiece { ply: number; move: string; role: Role }

/** What the Review of a game has to say about the piece of work. */
export interface WorkIn {
  topic: PlayTopic;
  /** How a game went that was played since they agreed: "left nothing". Before that, it is still a question. */
  went?: string;
  /** Where it went wrong in this game: two at most, the ones that lost the most. */
  moves: { ply: number; move: string; role?: Role }[];
  /** Pieces lost the same way in other games of the newest `of`: "You leave pieces" was what anyone would be told, their own queen wasn't. */
  before: (LeftPiece & { gameId: number; opponent: string })[];
  of: number;
  /** What it comes to in all their games, where there is no such piece to name. */
  costs: string;
}
