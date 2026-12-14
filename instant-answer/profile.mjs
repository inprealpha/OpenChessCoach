// Build time only. Include the exact browser assets used for the experiment.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export function engineProfile(root) {
  const hash = createHash('sha256');
  for (const file of [
    'node_modules/stockfish/bin/stockfish-18-lite-single.js',
    'node_modules/stockfish/bin/stockfish-18-lite-single.wasm',
    'node_modules/stockfish/bin/stockfish-18-lite.js',
    'node_modules/stockfish/bin/stockfish-18-lite.wasm',
    'packages/shared/src/engine.ts',
    'packages/shared/src/uci-engine.ts',
  ]) {
    const content = readFileSync(join(root, file));
    hash.update(file + ' ' + content.length + '\n').update(content);
  }
  return hash.digest('hex');
}
