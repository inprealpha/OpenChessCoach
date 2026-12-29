import { answerChance, chanceJudged, chanceOpened, chanceSeen, gradeSoon, keepChances, lookAhead, nextChance } from '../second-chances.ts';
import { AppError } from '../errors.ts';
import { gamesThrough } from '../imports/new-games.ts';
import type { HandlerMap } from './index.ts';

export const chanceHandlers: HandlerMap<'chances.next' | 'chances.opened' | 'chances.seen' | 'chances.ahead' | 'chances.answer' | 'chances.judged' | 'chances.keep'> = {
  'chances.next': async (req, { app }) => {
    const next = nextChance(app, req);
    // Somebody is at this game: its Review is what they open next.
    if (req.gameId !== undefined && !next.scan.running) void gradeSoon(app, req.gameId);
    return next;
  },
  'chances.opened': async (req, { app }) => {
    chanceOpened(app, req.position);
    return {};
  },
  'chances.seen': async (req, { app, connected }) => {
    // The device keeps what never reached the desktop. A desktop waking from sleep reads it with the close that followed.
    await Promise.resolve();
    if (!connected()) throw new AppError('cancelled', 'The connection closed first.');
    chanceSeen(app, req);
    return {};
  },
  'chances.ahead': async (req, { app, signal }) => {
    await lookAhead(app, req, signal);
    return {};
  },
  'chances.answer': async (req, ctx) => answerChance(ctx.app, req, ctx),
  'chances.judged': async (req, { app, connected }) => {
    // As for `chances.seen`: the device sends it again with its own time.
    await Promise.resolve();
    if (!connected()) throw new AppError('cancelled', 'The connection closed first.');
    chanceJudged(app, req);
    return {};
  },
  'chances.keep': async (_req, { app }) => ({ ...keepChances(app), ...gamesThrough(app) }),
};
