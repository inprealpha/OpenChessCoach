import { looksFree } from '@chess-coach/shared/chance-answer';
import { isSoundGrade } from '@chess-coach/shared/grader';
import { movePoints, repliesTo } from '@chess-coach/shared/second-chance-why';
import { AppError } from '../errors.ts';
import { getGame } from '../games.ts';
import { heldMoveOf } from '../held-move.ts';
import { howCommon } from '../how-common.ts';
import { getReview } from '../reviews.ts';
import { testingMoveOf } from '../testing-moves.ts';
import type { HandlerMap } from './index.ts';

/**
 * The searches behind the reasons a Review gives without the Coach, and how common the
 * Player's mistake is at their level: a few of one line each, when the move is opened.
 */
export const movePointHandlers: HandlerMap<'review.points' | 'review.testing' | 'review.held'> = {
  'review.points': async ({ gameId, ply }, { app, signal }) => {
    if (typeof gameId !== 'number' || !Number.isInteger(ply)) throw new AppError('bad-request', 'That is not a move.');
    const moves = getReview(app.db, gameId)?.moves;
    const move = moves?.[ply - 1];
    if (!moves || !move) throw new AppError('not-found', 'That move is not in a saved Review.');
    if (isSoundGrade(move.grade)) return { game: {}, best: {} };
    const analyse = (fen: string, multiPv?: number) => app.desktopEngine.analyse(fen, multiPv, signal);
    const [points, common, free] = await Promise.all([
      movePoints(analyse, move, repliesTo(moves, ply)),
      howCommon(app, getGame(app.db, gameId), move, signal),
      looksFree(analyse, move),
    ]);
    return { ...points, ...(common === undefined ? {} : { common }), ...(free ? { free } : {}) };
  },
  'review.testing': async ({ gameId }, { app }) => {
    if (typeof gameId !== 'number') throw new AppError('bad-request', 'That is not a game.');
    return { testing: await testingMoveOf(app, gameId) };
  },
  'review.held': async ({ gameId }, { app, signal }) => {
    if (typeof gameId !== 'number') throw new AppError('bad-request', 'That is not a game.');
    return { held: await heldMoveOf(app, gameId, signal) };
  },
};
