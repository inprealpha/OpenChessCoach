// The Coach's tools for the programs that take a tool as a JSON schema: Pi in this process, Codex and
// OpenCode through tool-server.ts. Claude's are in real.ts, as its SDK wants them.
import { MAX_QUESTION_PLIES } from '@chess-coach/shared/coach/engine-tool';
import { z } from 'zod';
import { GAME_FILTERS_JSON, GAMES_TOOL, GAMES_TOOL_DESCRIPTION } from './games-tool.ts';
import type { CoachCall } from './port.ts';

const EngineArgs = z.object({
  line: z.array(z.string()).max(MAX_QUESTION_PLIES).optional().describe("SAN moves played one after another from the brief's fen. Leave out for the brief's position."),
  move: z.string().optional().describe('One SAN move in the position after the line, to grade and explain.'),
  deeper: z.boolean().optional().describe('Search further ahead, for a position the first look leaves unexplained. Slower.'),
});
const ENGINE_ARGS_JSON = z.toJSONSchema(EngineArgs);

export interface CoachTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  run(args: unknown): Promise<{ text: string; refused: boolean }>;
}

/** The tools of one Coach call: the Engine and the saved games, where the call has them, each with its limits. */
export function coachTools({ engine, games }: CoachCall): CoachTool[] {
  return [
    ...(engine ? [{
      name: 'ask_engine',
      description: `Look at the position after a line of moves from the brief's position: the Engine's best moves there, what people at this level often play there, and optionally one move you name. At most ${engine.questionsLeft} questions per answer.`,
      inputSchema: ENGINE_ARGS_JSON,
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
      inputSchema: GAME_FILTERS_JSON,
      run: async (args: unknown) => ({ text: games.find(args), refused: false }),
    }] : []),
  ];
}
