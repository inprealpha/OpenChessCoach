import { getConceptKnowledge } from '../concepts.ts';
import type { HandlerMap } from './index.ts';

export const conceptHandlers: HandlerMap<'concepts.get'> = {
  'concepts.get': async (_req, { app }) => getConceptKnowledge(app.db, app.clock),
};
