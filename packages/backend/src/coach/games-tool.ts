// The Player's saved games as a tool of the Coach's (find-games.ts), for something the Player typed about their play.
// The model says which games; the counting, and whether a score is more than luck, stay in code.
import { z } from 'zod';
import type { GameFilters } from '../find-games.ts';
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
};
const Filters = z.object(GAME_FILTERS);

/** The tool for one answer. */
export class GamesTool {
  readonly maxCalls = MAX_CALLS;
  private asked = 0;
  /** What it has answered, line by line. */
  readonly said: string[] = [];
  private readonly look: (filters: GameFilters) => string;
  /** The day by the desktop's calendar, as "2026-12-27". */
  readonly today: string;

  constructor(today: string, look: (filters: GameFilters) => string) {
    this.today = today;
    this.look = look;
  }

  find(args: unknown): string {
    if (++this.asked > MAX_CALLS) return 'You have looked often enough. Answer now.';
    const filters = Filters.safeParse(args ?? {});
    if (!filters.success) return `That didn't fit: ${z.prettifyError(filters.error)}`;
    const says = this.look(filters.data);
    this.said.push(...says.split('\n'));
    return says;
  }
}
