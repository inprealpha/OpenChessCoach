import { isScreen } from '@chess-coach/shared/usage';
import { AppError } from '../errors.ts';
import { countToday } from '../usage.ts';
import type { HandlerMap } from './index.ts';

export const usageHandlers: HandlerMap<'usage.get' | 'usage.share' | 'usage.opened'> = {
  'usage.get': async (_req, { app }) => app.usage.sharing(),
  'usage.share': async (req, { app }) => {
    if (typeof req.share !== 'boolean') throw new AppError('bad-request', 'Say yes or no to sharing.');
    return app.usage.share(req.share);
  },
  'usage.opened': async (req, { app }) => {
    if (!isScreen(req.screen)) throw new AppError('bad-request', 'That is not a screen of the app.');
    countToday(app.db, app.clock, `screen:${req.screen}`);
    return {};
  },
};
