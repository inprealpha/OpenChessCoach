import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

import { walk } from './walk.mjs';

export function source(root, path) {
  return import(pathToFileURL(join(root, 'packages', path)).href);
}

export async function submissions(root, createSession, defaultsOnly = false) {
  const { legalMoves } = await source(root, 'shared/src/chess.ts');
  const { counterplayExample, counterplayLine, checkCounterplay, checkRepair } = await source(root, 'shared/src/counterplay.ts');
  const { checkedCounterplayFeedback } = await source(root, 'shared/src/counterplay-feedback.ts');
  const hash = createHash('sha256');
  const record = (...entry) => hash.update(JSON.stringify(entry) + '\n');
  const cards = await walk({
    legalMoves, counterplayExample, counterplayLine, checkCounterplay, checkRepair, checkedCounterplayFeedback,
  }, createSession, record, defaultsOnly);
  return { cards, resultsSha256:hash.digest('hex') };
}
