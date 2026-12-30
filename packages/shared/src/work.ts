// The one piece of work the Player said yes to. It stands on the main menu until they change it or drop it, with what
// the games since show. The desktop keeps it, counts and writes the words (backend/src/work.ts), with or without a Coach.
import type { Role } from 'chessops/types';
import type { Start } from './coach/types.ts';
import { ALONE } from './content/idea-puzzles.ts';
import type { PlayTopic } from './traits.ts';

/**
 * What the Player can work on, short enough for two or three lines of a small phone's menu. Always something to watch in every game: a
 * position they keep getting wrong didn't come back in nine games, so nothing was ever said of it and it was forgotten.
 */
export const WORK: Record<PlayTopic, string> = {
  // Not "what can be taken?": half of the readers asked whether theirs or the opponent's. Not "before each move": of 10,900
  // pieces that players rated 800 to 1800 left, 48 in 100 could be taken before they moved and 40 went to a square where they
  // could. "They moved" is a sign nobody misses; without "after your move" no reader looked at the square they were going to.
  taken: 'They moved: what can they take, now and after your move?',
  time: 'Don’t run out of time',
  'won-games': 'Finish the games you are winning',
  mates: 'Look for a quick mate',
  free: 'Take what is left for you to take',
  'opening-moves': 'Take care in the first ten moves',
  resigning: 'Don’t resign before it is lost',
};

/** The same question about one position, for somebody who works on it, where the opponent's best answer takes what they left. */
export const takeNow = (opponent: string): string => `What can ${opponent} take now?`;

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
  'won-games': { kind: 'got-away' },
};

/**
 * On half of the evenings with nothing to tell a piece had gone all the same: most of them were lost whatever they did, but one
 * evening in ten it hung in a game decided long before, and no reader who remembered such a rook called "they took nothing you left hanging" true.
 */
export const TOOK_NOTHING = 'they took nothing you left hanging while the game was still open';

/** Beside how a game against the app went: a Player had practised their goal in one, and the menu still waited for their next game. */
export const UNCOUNTED = 'Games against the app aren’t counted, as the app can stop you at a mistake.';

export interface WorkSoFar {
  topic: PlayTopic;
  /** "3 games since: you lost a piece you left hanging in 1." */
  since: string;
  /** "Clearly less often than before." All that the menu shows: a count that hardly moves is no news, and people stopped looking at it. */
  changed?: string;
  /** Enough games to have shown a change, and none: then the box below asks the Coach what else to do. */
  stuck?: true;
  /** How the last day they played went, for a week. */
  day?: DayAtWork;
  /** Only where there is no day to show: they played bullet since they agreed, which isn’t counted. */
  bullet?: boolean;
}

/**
 * How the games of one day went for the piece of work: "In 2 of today’s 4 games you lost a piece you left hanging, among
 * them", and a link to that move. Not how often they left something: on 71 of 123 real evenings such a count said nought.
 * A piece went on 34 of 46, mostly not in the newest game.
 */
export interface DayAtWork {
  says: string;
  /** `after`: how the sentence goes on, with the space it begins with. */
  at?: { text: string; gameId: number; ply: number; after: string };
  /** "In your 100 games before today, you lost such a piece in 25." One evening against it says nothing of getting better, and readers know it. */
  usual?: string;
}

/** A move of the Player's that left a piece, for a link to it. */
export interface LeftPiece { ply: number; move: string; role: Role }

/**
 * Pieces that really went in the Player's newest `of` games, the biggest first: "you leave pieces" was what anyone would be
 * told, their own queen wasn't. `times`: how many went in all. Where only the biggest are named it is said, or readers took it that they keep losing their queen.
 */
export interface LostPieces {
  of: number;
  times: number;
  biggest: LostPiece[];
}

/** `lost`: "a queen for a pawn". */
export interface LostPiece { gameId: number; ply: number; move: string; lost: string; opponent: string }

/** For the Coach, what the Player reads with a link at each move. */
export const lostSays = ({ of, times, biggest }: LostPieces): string =>
  `Pieces lost this way in the newest ${of} games: ${times}${times > biggest.length ? ', the biggest' : ''}: ${biggest.map((b) => `${b.lost} with ${b.move} against ${b.opponent}`).join(', ')}.`;

/** What the Review of a game has to say about the piece of work. */
export interface WorkIn {
  topic: PlayTopic;
  /** How a game went that was played since they agreed: "left nothing to be taken" (`wentSays`). Before that, it is still a question. */
  went?: string;
  /** Where it went wrong in this game: two at most, the ones that lost the most. */
  moves: { ply: number; move: string; role?: Role; /** Not among the game's moves: the app stopped there. */ takenBack?: true }[];
  /** A game against the app. */
  uncounted?: true;
  /** The biggest piece lost the same way in another game. */
  before: LostPiece | null;
  /** What it comes to in all their games, where there is no such piece to name. */
  costs: string;
}

/**
 * How a game went: "you left your queen to be taken with 3. Qg4.", in parts, so that a screen links each move that is on its
 * board. By the piece: of "you left something: 3. Qg4 (taken back)" six of six readers asked what was left, and most took "taken back" for a recapture.
 */
export function wentSays({ topic, went, moves }: Pick<WorkIn, 'topic' | 'went' | 'moves'>): { text: string; move?: { ply: number; onBoard: boolean } }[] {
  if (!went) return [];
  const pieces = topic === 'taken' && moves.length > 0;
  return [
    { text: `you ${pieces ? 'left' : `${went}${moves.length ? ':' : ''}`}` },
    ...moves.flatMap((m, i) => [
      { text: `${i ? ' and' : ''} ${pieces ? `${m.role ? `your ${m.role}` : 'something'}${i ? '' : ' to be taken'} with ` : ''}` },
      { text: m.move, move: { ply: m.ply, onBoard: !m.takenBack } },
      ...(m.takenBack ? [{ text: ' (you took the move back)' }] : []),
    ]),
    { text: '.' },
  ];
}
