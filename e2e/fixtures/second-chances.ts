import type { GradedMove } from '../../packages/shared/src/analysis.ts';
import type { AppFixture } from './app.ts';

export interface ChanceRow { ply: number; position: string; data: string }

/** What the desktop knows about the position on the board, which the screen keeps to itself. */
export async function answerTo(app: AppFixture, fen: string): Promise<GradedMove> {
  const row = (await app.rows<ChanceRow>('second_chances')).find((r) => fen.startsWith(r.position));
  return JSON.parse(row!.data) as GradedMove;
}
