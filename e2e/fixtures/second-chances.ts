import type { GradedMove } from '../../packages/shared/src/analysis.ts';
import type { Page } from '@playwright/test';
import { legalMoves, playLine } from '../../packages/shared/src/chess.ts';
import { mistakesApart } from '../../packages/backend/src/verify/seed.ts';
import { expect, fenOf, play, type AppFixture } from './app.ts';

export interface ChanceRow { ply: number; position: string; data: string }

/** What the desktop knows about the position on the board, which the screen keeps to itself. */
export async function answerTo(app: AppFixture, fen: string): Promise<GradedMove> {
  const row = (await app.rows<ChanceRow>('second_chances')).find((r) => fen.startsWith(r.position));
  return JSON.parse(row!.data) as GradedMove;
}

/** For a day with two positions: once the seeded game is looked through, puts its mistakes in games of their own. */
export async function twoToTry(app: AppFixture): Promise<void> {
  await expect.poll(async () => (await app.rows('game_scans')).length, { timeout: 40_000 }).toBe(1);
  mistakesApart(app.app.db);
}

/** Plays a move in a second chance and, where it is refuted, an answer for the opponent: `reply`, or any. */
export async function tryMove(page: Page, uci: string, reply?: string): Promise<void> {
  await play(page, uci);
  const asked = page.getByText(/^(White|Black) has a good answer to that\. Play it\.$/);
  await expect(reply ? asked : asked.or(page.locator('.words .lead').getByText(/ works\.$/)).or(page.getByRole('button', { name: 'Try again' })).first()).toBeInViewport();
  if (await asked.isVisible()) await play(page, reply ?? legalMoves(await fenOf(page))[0]!);
}

/**
 * Plays the best move of the second chance on the board, for a Player of 1400 or more, where others of their level then go
 * wrong. As if Maia-3 were here, and half of them played `wrong`.
 */
export async function toNextMove(page: Page, app: AppFixture) {
  const mistake = await answerTo(app, await fenOf(page));
  const [uci, reply, next] = mistake.candidates[0]!.pv as [string, string, string];
  const line = playLine(mistake.fenBefore, [uci, reply, next]);
  const fen = line[1]!.fenAfter;
  const { desktopEngine, temptingMoves } = app.app.context;
  const graded = await Promise.all(legalMoves(fen).map(async (m) => (await desktopEngine.sweep([m], fen, new AbortController().signal))[0]!));
  const wrong = graded.find((m) => m.grade === 'Blunder')!;
  Object.assign(temptingMoves, { suggestMaia: async ({ moves }: { moves: string[] }) => ({ moves: [], probabilities: new Map(moves.length === mistake.ply + 1 ? [[wrong.uci, 0.5], [next, 0.5]] : []) }) });
  app.app.db.prepare("UPDATE profile SET level = 'club'").run();
  await play(page, uci);
  await expect(page.locator('.words .lead')).toHaveText(/ And now\?$/);
  await expect.poll(() => fenOf(page)).toBe(fen);
  return { mistake, wrong, sans: line.map((m) => m.san) as [string, string, string] };
}
