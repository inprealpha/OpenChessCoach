// Run with Node 24 in the repository root. Supply an absolute path to this file.
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const load = path => import(pathToFileURL(resolve('packages', path)));
const { counterplayExample, checkCounterplay, checkRepair } = await load('shared/src/counterplay.ts');
const card = counterplayExample('castle');
const stub = async (fen, { history, searchMoves }) => {
  const path = history.moves.slice(card.moves.length).join(' ');
  const move = searchMoves?.[0];
  const [uci, cp] = {
    '': ['d7d5', 0],
    'd7d5': move === 'e1g1' ? ['e1g1', -45] : ['c4d3', 4],
    'd7d5 e1g1': ['d5c4', 230],
  }[path];
  if (move) assert.equal(move, uci);
  return { fen, depth: 15, lines: [{ pv: [uci], score: { cp }, depth: 15 }] };
};
const proof = await checkCounterplay(card, card.stop, card.reply, stub);
const reuse = await checkRepair(card, card.stop, card.plan, stub);
console.log('Controlled conflicting search scores', proof.status, reuse.status);
// A conflict must cause abstention or rejection in at least one stage.
assert.ok(proof.status !== 'accepted' || reuse.status !== 'accepted', 'The refuted plan passed as its own repair');
