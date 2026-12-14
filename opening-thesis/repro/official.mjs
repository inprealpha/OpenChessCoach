// Read a JSON array of [UCI history, rating, opponent rating]. No network requests.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

function moduleFromRepo (name) {
  const source = resolve(process.env.OCC_REPO, 'packages', name + '.ts');
  return import(pathToFileURL(source).href);
}
const { INITIAL_FEN } = await moduleFromRepo('shared/src/chess');
const { MaiaTemptingMoves } = await moduleFromRepo('backend/src/tempting-moves/maia');
const bytes = readFileSync(process.env.OCC_MAIA);
const expected = '10ab0eeee51592dcf1593ccac0a8bd2d64d516e0191d384370ee74d129b472e9';
assert.equal(createHash('sha256').update(bytes).digest('hex'), expected);
const model = await MaiaTemptingMoves.load(bytes, 1);
const requests = JSON.parse(readFileSync(0, 'utf8'));
const responses = [];
try {
  for (const [moves, rating, opponentRating] of requests) {
    const suggestion = await model.suggest({ startFen: INITIAL_FEN, moves, rating, opponentRating });
    responses.push(Object.fromEntries(suggestion.probabilities));
  }
} finally {
  await model.close();
}
process.stdout.write(JSON.stringify(responses));
