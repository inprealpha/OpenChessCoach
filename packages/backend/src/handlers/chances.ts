import { answerChance, nextChance } from '../second-chances.ts';
import type { HandlerMap } from './index.ts';

export const chanceHandlers: HandlerMap<'chances.next' | 'chances.answer'> = {
  'chances.next': async (req, { app }) => nextChance(app, req.more === true),
  'chances.answer': async (req, { app, signal }) => answerChance(app, req, signal),
};
