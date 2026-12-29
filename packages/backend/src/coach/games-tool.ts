// The Player's saved games and their moves as two tools of the Coach's (find-games.ts, find-moves.ts), for something the Player typed about their play.
// The model says which games; the counting, and whether a score is more than luck, stay in code.
import { z } from 'zod';
import { ENDINGS } from '../endings.ts';
import type { GameFilters } from '../find-games.ts';
import { MOVE_COLUMNS, type MoveQuestion } from '../find-moves.ts';
import { SPEEDS } from '../game-record.ts';
import { MISTAKE_KINDS } from '../quick-look.ts';

/** Few answers need more than two, and each costs about two seconds. */
const MAX_CALLS = 4;

export const GAMES_TOOL = 'find_my_games';
export const GAMES_TOOL_DESCRIPTION = "Finds the Player's games that fit all the filters you give. Answers with how many there are, the score and whether it is more than luck, the newest five with what went wrong, and without an opening, a result or a mistake also the score in each opening.";

export const GAME_FILTERS = {
  opening: z.string().optional().describe('Part of an opening\'s name, such as "Caro-Kann".'),
  color: z.enum(['white', 'black']).optional().describe('What the Player had.'),
  speed: z.enum(SPEEDS).optional().describe('Only these games, held against the others at this speed.'),
  opponent: z.enum(['stronger', 'weaker']).optional().describe('By rating.'),
  from: z.string().optional().describe('First day, as 2026-12-01.'),
  to: z.string().optional().describe('Last day.'),
  newest: z.number().int().positive().optional().describe('Only the newest so many of them, such as 20.'),
  minMoves: z.number().optional().describe('The least number of moves. A long game is one from 41 moves on.'),
  maxMoves: z.number().optional(),
  result: z.enum(['won', 'lost', 'drew']).optional().describe('List only these. The score is still over all that fit.'),
  gotAway: z.boolean().optional().describe('List and count only games they were winning and didn’t win.'),
  mistake: z.enum(MISTAKE_KINDS).optional().describe('List and count only games in which they went wrong like this.'),
  ending: z.enum(ENDINGS).optional().describe('Only games that came to an ending: with these pieces beside kings and pawns, or none, or any few. For how they do in endgames, never the length of the game.'),
};
const Filters = z.object(GAME_FILTERS);

export const MOVES_TOOL = 'find_my_moves';
export const MOVES_TOOL_DESCRIPTION = `Finds the Player's own moves that fit a condition, for any idea about how to play: how often they do it, how often it is a mistake, whether they do it more than their opponents, and examples from their games where it was sound and where it was not, with the engine's lines. Each row is one move of theirs. Columns:\n${MOVE_COLUMNS}`;
export const MOVE_ARGS = {
  where: z.string().optional().describe("Leave it out to hear what stands out in how they play, beside their opponents. Otherwise a condition in SQL on the columns, such as: piece = 'queen' AND move <= 8 AND takes IS NULL"),
  instead: z.string().optional().describe('Another condition to hold it against, such as what the idea says to do.'),
};
const MoveArgs = z.object(MOVE_ARGS);

interface Looks {
  games: (filters: GameFilters) => string;
  moves: (question: MoveQuestion) => Promise<string>;
}

/** Both tools for one answer. They share its limit. */
export class GamesTool {
  readonly maxCalls = MAX_CALLS;
  private asked = 0;
  /** What they have answered, line by line. */
  readonly said: string[] = [];
  private readonly looks: Looks;
  /** The day by the desktop's calendar, as "2026-12-27". */
  readonly today: string;

  constructor(today: string, looks: Looks) {
    this.today = today;
    this.looks = looks;
  }

  findGames(args: unknown): Promise<string> {
    return this.answer(Filters, args, this.looks.games);
  }

  findMoves(args: unknown): Promise<string> {
    return this.answer(MoveArgs, args, this.looks.moves);
  }

  private async answer<T>(shape: z.ZodType<T>, args: unknown, look: (asked: T) => string | Promise<string>): Promise<string> {
    if (++this.asked > MAX_CALLS) return 'You have looked often enough. Answer now.';
    const asked = shape.safeParse(args ?? {});
    if (!asked.success) return `That didn't fit: ${z.prettifyError(asked.error)}`;
    const says = await look(asked.data);
    this.said.push(...says.split('\n'));
    return says;
  }
}
