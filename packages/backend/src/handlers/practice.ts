import { nextTurn } from '../practice.ts';
import { checkTurn } from '../practice-check.ts';
import { answerChance, nextChance } from '../second-chances.ts';
import type { HandlerMap } from './index.ts';

export const practiceHandlers: HandlerMap<'practice.next' | 'practice.check' | 'chances.next' | 'chances.answer'> = {
  'practice.next': async (_req, { app, signal }) => nextTurn(app, signal),
  'practice.check': async (req, { app, signal, connected }) => checkTurn(app, req, signal, connected),
  'chances.next': async (req, { app }) => nextChance(app, req.more === true),
  'chances.answer': async (req, { app, signal }) => answerChance(app, req, signal),
};
