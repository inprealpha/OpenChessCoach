// node --experimental-strip-types verify-trio.ts [--json]
import assert from 'node:assert/strict';
import { INITIAL_FEN, isCheck, legalMoves, outcomeOf, playUci } from '@chess-coach/shared/chess';
import { findTrio } from './trio.ts';

const examples = [
  ['4rk2/2q2pp1/pp1bQ3/2p5/P6p/4R3/1PPP2P1/2B2R1K b - - 0 24', 'Qd8 Qb7 Qd7', 'Qxf7# Qxe8#'],
  ['8/p6Q/2k2pp1/2p2q2/7K/6PP/8/8 w - - 0 46', 'Qh8 Qh5 Qh6', 'Qg5# Qxh5#'],
  ['2b2r1k/p3Nppp/P7/3p4/3P4/1PB1nNPq/5P1P/R2Q1RK1 w - - 0 24', 'Ng5 Ne1 Nh4', 'Qg2# Qxf1#'],
  ['r3r1k1/1p3ppp/p7/2pP4/4b1qP/8/P5PK/2R1R3 w - - 4 29', 'Rh1 Rg1 Re2', 'Qxg2# Qxh4#'],
] as const;

assert.equal(findTrio('invalid').status, 'invalid');
assert.equal(findTrio(INITIAL_FEN).status, 'none');
assert.equal(findTrio('7k/6Q1/6K1/8/8/8/8/8 b - - 0 1').status, 'none');
assert.equal(findTrio(INITIAL_FEN, 0).status, 'capped');
const output = [];
for (const [fen, alternatives, expectedMates] of examples) {
  const result = findTrio(fen);
  assert(result.status === 'found');
  const rows = result.branches;
  assert.equal(rows.map(t => t.setup.san).join(' '), alternatives);
  assert.equal(rows[0].checks[0].san + ' ' + rows[1].checks[1].san, expectedMates);
  assert.equal(new Set(rows.map(t => t.setup.uci.slice(0, 2))).size, 1);
  assert.equal(new Set(rows.map(t => t.setup.uci)).size, 3);
  assert.deepEqual(rows.map(t => t.mate), [rows[0].checks[0].uci, rows[0].checks[1].uci, null]);
  const short = findTrio(fen, result.work - 1);
  assert.deepEqual(short, { status: 'capped', work: result.work - 1 });
  assert.deepEqual(findTrio(fen, result.work), result);
  let shortcut = 0;
  for (const row of rows) {
    assert.deepEqual(playUci(fen, row.setup.uci), row.setup);
    assert(!/[x+#O=]/.test(row.setup.san));
    const child = row.setup.fenAfter;
    // Do not infer mate from '#'. Test every legal reply by outcome.
    const mates = legalMoves(child).filter(m => outcomeOf(playUci(child, m)!.fenAfter)?.reason === 'checkmate');
    assert.deepEqual(mates, row.mate ? [row.mate] : []);
    assert.deepEqual(row.checks.map(c => c.uci), rows[0].checks.map(c => c.uci));
    for (const check of row.checks) {
      const p = playUci(child, check.uci)!;
      assert.equal(check.san, p.san);
      assert(isCheck(p.fenAfter));
      assert.deepEqual(check.escapes.map(e => e.uci).sort(), legalMoves(p.fenAfter).sort());
      for (const e of check.escapes) assert.equal(playUci(p.fenAfter, e.uci)!.san, e.san);
    }
    const unrecaptured = row.checks.filter(c => !c.escapes.some(e => c.uci.slice(2,4) === e.uci.slice(2,4)));
    const guess = unrecaptured.length === 1 ? unrecaptured[0]!.uci : null;
    shortcut += Number(guess === row.mate);
  }
  output.push({ fen, work: result.work, rows, shortcut });
}
if (process.argv.includes('--json')) {
  console.log(JSON.stringify(output));
} else {
  for (const item of output) {
    console.log(item.fen, 'work', item.work, 'shortcut', item.shortcut, '/3');
    for (const r of item.rows) console.log(' ', r.setup.san, r.checks.map(c => [c.san, ...c.escapes.map(e => e.san)].join(' ')).join(' / '));
  }
  for (const [fen] of examples) {
    const samples = [];
    for (let i = 0; i < 9; ++i) {
      const start = performance.now();
      assert.equal(findTrio(fen).status, 'found');
      samples.push(performance.now() - start);
    }
    console.log('warm median milliseconds', samples.sort((a,b) => a-b)[4]!.toFixed(2));
  }
}
