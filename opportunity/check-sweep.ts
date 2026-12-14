import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findTrio } from './trio.ts';

const examples = JSON.parse(readFileSync('trios.json', 'utf8'));
const rows = readFileSync('prefilter.jsonl', 'utf8').trim().split('\n').map(x => JSON.parse(x));
const counts = { found: 0, none: 0, capped: 0, invalid: 0 };
for (const row of rows) {
  const result = findTrio(row.b);
  assert(result.work <= 1500);
  counts[result.status]++;
  if (result.status !== 'found') continue;
  for (const branch of result.branches) {
    assert.notEqual(branch.setup.uci, row.a);
    assert.deepEqual(row.m[branch.setup.uci] ?? [], branch.mate ? [branch.mate] : []);
  }
}
assert.deepEqual(counts, { found: 9, none: 129, capped: 1, invalid: 0 });
for (const sample of examples) {
  const result = findTrio(sample.fen);
  assert(result.status === 'found');
  assert.deepEqual(result.branches, sample.rows);
}
console.log('Bounded search on', rows.length, 'positions', counts);
