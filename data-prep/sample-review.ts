// Regenerate the one public Italian Game's Engine cache. Fixed depth, five
// lines and one thread make it reproducible even on a different desktop.
// No Player data or Coach response goes in this file.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parseSinglePgn } from '../packages/shared/src/pgn.ts';
import { playLine } from '../packages/shared/src/chess.ts';
import { SAMPLE_GAME_PGN } from '../packages/shared/src/sample-game.ts';
import { createNodeEngine } from '../packages/backend/src/engine/node-engine.ts';
import { DESKTOP_ENGINE } from '../packages/backend/src/engine/service.ts';

const { startFen, moves } = parseSinglePgn(SAMPLE_GAME_PGN);
const engine = await createNodeEngine(1);
const options = DESKTOP_ENGINE;
const positions = [];
for (const fen of [startFen, ...playLine(startFen, moves).map(m => m.fenAfter)]) {
  const result = await engine.analyse(fen, options);
  if (result.depth !== options.depth || !result.lines.length) throw new Error('Incomplete sample search');
  positions.push(result);
}
engine.dispose();
const version = createRequire(import.meta.url)('stockfish/package.json').version as string;
const data = { version, ...options, positions };
writeFileSync(new URL('../data/sample-review.json', import.meta.url), JSON.stringify(data) + '\n');
console.log(`Saved ${positions.length} positions with Stockfish ${version} at depth ${options.depth}.`);
