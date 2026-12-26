import type { GradedMove } from '@chess-coach/shared/analysis';
import { legalMoves, playLine, playUci } from '@chess-coach/shared/chess';
import { isBadGrade } from '@chess-coach/shared/grader';
import type { Review } from '@chess-coach/shared/protocol';
import { soundMoves } from '@chess-coach/shared/testing-move';
import { expect, it, vi } from 'vitest';
import type { VerifyInstance } from '../src/verify/instance.ts';
import { client, instance, rows } from './helpers.ts';

/**
 * Stands in for Maia-3, which verify mode never loads: after `hard`, played at `ply`, six in ten leave
 * their queen where it can be taken. After any other move everyone finds the Engine's reply.
 */
function people(app: VerifyInstance, review: Review, ply: number, hard: string, own?: (fen: string) => string): { rating?: number; opponentRating?: number; moves: readonly string[] }[] {
  const asked: { rating?: number; opponentRating?: number; moves: readonly string[] }[] = [];
  app.app.context.temptingMoves.suggestMaia = async (req) => {
    asked.push(req);
    const at = req.moves.length;
    const fen = playLine(req.startFen, req.moves).at(-1)!.fenAfter;
    // The Player's own next move.
    if (review.moves[at - 1]?.side !== review.playerSide) return { moves: [], probabilities: new Map(own ? [[own(fen), 1]] : []) };
    const best = review.moves[at - 1]!.candidates.find((c) => c.uci === req.moves.at(-1))?.pv[1] ?? review.moves[at]!.candidates[0]!.uci;
    const wrong = at === ply && req.moves.at(-1) === hard ? hangs(fen) : undefined;
    return { moves: [], probabilities: new Map<string, number>(wrong ? [[wrong, 0.6], [best, 0.4]] : [[best, 1]]) };
  };
  return asked;
}

/** A move that leaves the queen where a pawn or a piece can take it. */
function hangs(fen: string): string {
  return legalMoves(fen).find((uci) => {
    const move = playUci(fen, uci)!;
    return move.san.startsWith('Q') && !move.san.includes('x') && legalMoves(move.fenAfter).some((r) => r.slice(2, 4) === uci.slice(2, 4));
  })!;
}

/** The first of the Player's moves with a choice of sound moves, where a queen can go wrong after one they didn't play. */
function choice(review: Review): { move: GradedMove; hard: string } {
  for (const move of review.moves) {
    const hard = soundMoves(move, review.playerSide)?.find((m) => m.uci !== move.uci && hangs(playUci(move.fenBefore, m.uci)!.fenAfter));
    if (hard) return { move, hard: hard.uci };
  }
  throw new Error('no such move in this game');
}

it('finds the sound move that most opponents answer wrongly, once, with no Coach call', async () => {
  const app = await instance();
  const c = await client(app);
  await expect(c.request('review.testing', { gameId: 1 })).rejects.toMatchObject({ code: 'not-found' });
  const review = await c.request('review.start', { gameId: 1 });
  const { move, hard } = choice(review);
  const asked = people(app, review, move.ply, hard);
  const [one, two] = await Promise.all([c.request('review.testing', { gameId: 1 }), c.request('review.testing', { gameId: 1 })]);
  expect(two).toEqual(one);
  const testing = one.testing!;
  expect(testing).toMatchObject({ ply: move.ply, uci: hard, moves: expect.arrayContaining([{ uci: hard, san: expect.any(String), wrong: 0.6 }]) });
  // The move played is among them, and the order says nothing.
  expect(testing.moves.map((m) => m.uci)).toContain(move.uci);
  expect(testing.moves.map((m) => m.san)).toEqual(testing.moves.map((m) => m.san).toSorted());
  expect(testing.moves.filter((m) => m.uci !== hard).every((m) => m.wrong === 0)).toBe(true);
  expect(isBadGrade(testing.trap.move.grade)).toBe(true);
  // What the usual mistake missed is often why it fails.
  expect(testing.trap.move.candidates).toHaveLength(1);
  expect(testing.trap.replies[0]).toMatch(/^[a-h][1-8]/);
  // The game isn't changed by looking at it, and a second look costs nothing.
  const guesses = asked.length;
  expect(await c.request('review.testing', { gameId: 1 })).toEqual(one);
  expect(asked.length).toBe(guesses);
  expect(rows(app, 'SELECT game_id FROM testing_moves')).toEqual([{ game_id: 1 }]);
  expect(rows(app, 'SELECT * FROM coach_calls')).toEqual([]);
});

it('leaves out a move after which the Player goes wrong as easily', async () => {
  const app = await instance();
  const c = await client(app);
  const review = await c.request('review.start', { gameId: 1 });
  const { move, hard } = choice(review);
  people(app, review, move.ply, hard, (fen) => hangs(fen) ?? legalMoves(fen)[0]!);
  expect(await c.request('review.testing', { gameId: 1 })).toEqual({ testing: null });
  expect(rows(app, 'SELECT data FROM testing_moves')).toEqual([{ data: null }]);
});

it('says nothing without Maia-3, and looks again once it is there', async () => {
  const app = await instance();
  const c = await client(app);
  const review = await c.request('review.start', { gameId: 1 });
  const sweep = vi.spyOn(app.app.context.desktopEngine, 'sweep');
  expect(await c.request('review.testing', { gameId: 1 })).toEqual({ testing: null });
  expect(sweep).not.toHaveBeenCalled();
  expect(rows(app, 'SELECT * FROM testing_moves')).toEqual([]);
  const { move, hard } = choice(review);
  people(app, review, move.ply, hard);
  expect((await c.request('review.testing', { gameId: 1 })).testing).toMatchObject({ uci: hard });
});

it('goes with the Review it was found in', async () => {
  const app = await instance();
  const c = await client(app);
  const review = await c.request('review.start', { gameId: 1 });
  const { move, hard } = choice(review);
  people(app, review, move.ply, hard);
  await c.request('review.testing', { gameId: 1 });
  await c.request('games.delete', { gameId: 1, dropReview: true });
  expect(rows(app, 'SELECT * FROM testing_moves')).toEqual([]);
});
