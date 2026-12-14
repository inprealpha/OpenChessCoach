import { nextTurn } from '../practice.ts';
import { checkTurn } from '../practice-check.ts';
import type { HandlerMap } from './index.ts';

export const practiceHandlers: HandlerMap<'practice.next' | 'practice.check'> = {
  'practice.next': async (_req, { app, signal }) => nextTurn(app, signal),
  'practice.check': async (req, { app, signal, connected }) => checkTurn(app, req, signal, connected),
};
