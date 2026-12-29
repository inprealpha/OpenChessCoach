// The Coach's tools, the same for every Coach: Claude and Pi run them in this process, Codex and OpenCode
// reach them through tool-server.ts.
import { MAX_QUESTION_PLIES } from '@chess-coach/shared/coach/engine-tool';
import { z } from 'zod';
import { GAME_FILTERS, GAMES_TOOL, GAMES_TOOL_DESCRIPTION, MOVE_ARGS, MOVES_TOOL, MOVES_TOOL_DESCRIPTION } from './games-tool.ts';
import type { CoachCall } from './port.ts';

const ENGINE_ARGS = {
  line: z.array(z.string()).max(MAX_QUESTION_PLIES).optional().describe("SAN moves played one after another from the brief's fen. Leave out for the brief's position."),
  move: z.string().optional().describe('One SAN move in the position after the line, to grade and explain.'),
  deeper: z.boolean().optional().describe('Search further ahead, for a position the first look leaves unexplained. Slower.'),
};
const EngineArgs = z.object(ENGINE_ARGS);

export interface CoachTool {
  name: string;
  description: string;
  args: z.ZodRawShape;
  run(args: unknown): Promise<{ text: string; refused: boolean }>;
}

/** What a tool takes, for a program that reads JSON. */
export const inputSchema = ({ args }: CoachTool): Record<string, unknown> => z.toJSONSchema(z.object(args));

/** How many calls a Coach's tools take in all, refused ones included. Past their limits they tell the Coach to answer, and a Coach that goes on is stopped. */
export const mostCalls = ({ engine, games }: CoachCall): number => (engine?.maxCalls ?? 0) + (games?.maxCalls ?? 0);

/** The tools of one Coach call: the Engine and the saved games, where the call has them, each with its limits. */
export function coachTools({ engine, games }: CoachCall): CoachTool[] {
  return [
    ...(engine ? [{
      name: 'ask_engine',
      description: `Look at the position after a line of moves from the brief's position: the Engine's best moves there, what people at this level often play there, and optionally one move you name. At most ${engine.questionsLeft} questions per answer.`,
      args: ENGINE_ARGS,
      run: async (args: unknown) => {
        const question = EngineArgs.safeParse(args ?? {});
        if (!question.success) return { text: `That didn't fit: ${z.prettifyError(question.error)}`, refused: true };
        const { line, move, deeper } = question.data;
        return engine.ask({ ...(line ? { line } : {}), ...(move ? { move } : {}), ...(deeper ? { deeper } : {}) });
      },
    }] : []),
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
