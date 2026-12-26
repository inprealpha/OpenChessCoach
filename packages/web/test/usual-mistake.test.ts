// What a Review praises and asks about the usual mistake: only where it can say why that mistake fails.
import { expect, it, vi } from 'vitest';
import type { GradedMove } from '@chess-coach/shared/analysis';
import { playUci, turnOf } from '@chess-coach/shared/chess';
import { gradeMove } from '@chess-coach/shared/grader';
import type { Review } from '@chess-coach/shared/protocol';

const request = vi.hoisted(() => vi.fn());
vi.mock('../src/lib/api.svelte.ts', () => ({ api: { state: 'online', request } }));
vi.mock('../src/lib/kept-chances.svelte.ts', () => ({ chanceSeen: vi.fn() }));
vi.stubGlobal('$state', (value: unknown) => value);
const { heldMovesStore } = await import('../src/lib/held-moves.svelte.ts');
const { testingMovesStore } = await import('../src/lib/testing-moves.svelte.ts');

function trap(fen: string, uci: string, ...replies: string[]): { move: GradedMove; replies: string[] } {
  const played = { cp: -400 }, best = { cp: 20 };
  return { move: { ...playUci(fen, uci)!, ply: 1, side: turnOf(fen), candidates: [], playedScore: played, ...gradeMove({ best, played, isTopMove: false, givesMate: false, queenOrRookEnding: false }) }, replies };
}
const FORKED = trap('rnb1kb1r/ppp1pppp/8/3q4/8/8/PPPP1PPP/R1BQKBNR w KQkq - 0 5', 'b2b3', 'd5e5', 'g1e2', 'e5a1');
const UNEXPLAINED = trap('8/8/8/1P5Q/K3rb2/3k4/8/8 w - - 1 54', 'a4a3', 'f4d6');

it.each([['is there', FORKED, true], ['is not, with nothing left behind', UNEXPLAINED, false]])('when the reason %s', async (_, usual, shown) => {
  const review = { gameId: shown ? 1 : 2, createdAt: 'now' } as Review;
  request.mockImplementation(async (name: string) => (name === 'review.held' ? { held: { ply: 1, danger: 0.6, trap: { ...usual, further: {} } } } : { testing: { ply: 1, moves: [], uci: 'a1a2', trap: usual, point: {} } }));
  await heldMovesStore.ask(review);
  await testingMovesStore.ask(review);
  expect([!!heldMovesStore.of(review), !!testingMovesStore.of(review)]).toEqual([shown, shown]);
});
