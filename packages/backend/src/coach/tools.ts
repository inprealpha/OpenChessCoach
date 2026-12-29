// The Coach's tools, the same for every Coach: Claude and Pi run them in this process, Codex and OpenCode
// reach them through tool-server.ts.
import { MAX_QUESTION_PLIES, type EngineQuestion } from '@chess-coach/shared/coach/engine-tool';
import { z } from 'zod';
import { BOARD_ARGS, BOARD_TOOL, BOARD_TOOL_DESCRIPTION } from './board-tool.ts';
import { GAME_FILTERS, GAMES_TOOL, GAMES_TOOL_DESCRIPTION, MOVE_ARGS, MOVES_TOOL, MOVES_TOOL_DESCRIPTION } from './games-tool.ts';
import type { CoachCall } from './port.ts';

const engineArgs = (position: string) => ({
  line: z.array(z.string()).max(MAX_QUESTION_PLIES).optional().describe(`SAN moves played one after another from ${position}. Leave out for that position itself.`),
  move: z.string().optional().describe('One SAN move in the position after the line, to grade and explain.'),
  deeper: z.boolean().optional().describe('Search further ahead, for a position the first look leaves unexplained. Slower.'),
});

export interface CoachTool {
  name: string;
  description: string;
  args: z.ZodRawShape;
  run(args: unknown): Promise<{ text: string; refused: boolean }>;
}

/** What a tool takes, for a program that reads JSON. */
export const inputSchema = ({ args }: CoachTool): Record<string, unknown> => z.toJSONSchema(z.object(args));

/** How many calls a Coach's tools take in all, refused ones included. Past their limits they tell the Coach to answer, and a Coach that goes on is stopped. */
export const mostCalls = ({ engine, games, board }: CoachCall): number => (engine?.maxCalls ?? 0) + (games?.maxCalls ?? 0) + (board?.maxCalls ?? 0);

/** Questions to the Engine about `position` and what follows from it. */
function engineTool(position: string, most: string, ask: (question: EngineQuestion) => Promise<{ text: string; refused: boolean }>): CoachTool {
  const args = engineArgs(position);
  const shape = z.object(args);
  return {
    name: 'ask_engine',
    description: `Look at the position after a line of moves from ${position}: the Engine's best moves there, what people at this level often play there, and optionally one move you name.${most}`,
    args,
    run: async (given) => {
      const question = shape.safeParse(given ?? {});
      if (!question.success) return { text: `That didn't fit: ${z.prettifyError(question.error)}`, refused: true };
      const { line, move, deeper } = question.data;
      return ask({ ...(line ? { line } : {}), ...(move ? { move } : {}), ...(deeper ? { deeper } : {}) });
    },
  };
}

/** The tools of one Coach call: the Engine, the saved games and the board, where the call has them, each with its limits. */
export function coachTools({ engine, games, board }: CoachCall): CoachTool[] {
  return [
    ...(engine ? [engineTool("the brief's position", ` At most ${engine.questionsLeft} questions per answer.`, (q) => engine.ask(q))] : []),
    ...(board ? [
      { name: BOARD_TOOL, description: BOARD_TOOL_DESCRIPTION, args: BOARD_ARGS, run: (args: unknown) => board.show(args) },
      engineTool('the position on the board', '', (q) => board.ask(q)),
    ] : []),
    ...(games ? [{
      name: GAMES_TOOL,
      description: GAMES_TOOL_DESCRIPTION,
      args: GAME_FILTERS,
      run: async (args: unknown) => ({ text: await games.findGames(args), refused: false }),
    }, {
      name: MOVES_TOOL,
      description: MOVES_TOOL_DESCRIPTION,
      args: MOVE_ARGS,
      run: async (args: unknown) => ({ text: await games.findMoves(args), refused: false }),
    }] : []),
  ];
}
