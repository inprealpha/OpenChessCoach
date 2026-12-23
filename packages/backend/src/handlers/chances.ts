import { answerChance, chanceOpened, chanceSeen, keepChances, nextChance } from '../second-chances.ts';
import type { HandlerMap } from './index.ts';

export const chanceHandlers: HandlerMap<'chances.next' | 'chances.opened' | 'chances.seen' | 'chances.answer' | 'chances.keep'> = {
  'chances.next': async (req, { app }) => nextChance(app, req),
  'chances.opened': async (req, { app }) => {
    chanceOpened(app, req.position);
    return {};
  },
  'chances.seen': async (req, { app }) => {
    chanceSeen(app, req.gameId, req.ply);
    return {};
  },
  'chances.answer': async (req, { app, signal }) => answerChance(app, req, signal),
  'chances.keep': async (_req, { app }) => keepChances(app),
};
