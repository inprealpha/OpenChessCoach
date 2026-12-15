// Independently recompute every stored quantile from the measured calls.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const { meta, cases, ms, samplesGzipBase64 } = JSON.parse(readFileSync(process.argv[2] ?? new URL('timings.json', import.meta.url)));
const raw = JSON.parse(gunzipSync(Buffer.from(samplesGzipBase64, 'base64')));
assert.equal(raw.unit, 'us');
assert.equal(raw.orders.length, 10);
const ids = meta.variants.map((_,i) => i);
for (const row of raw.orders) assert.deepEqual([...row].sort(), ids);
for (const i of ids) {
  for (const j of ids) {
    assert.equal(raw.orders.filter(row => row[i] === j).length, 2);
    if (i !== j) assert.equal(raw.orders.filter(row => row[row.indexOf(i)+1] === j).length, 2);
  }
}
const q = (arr, pct) => [...arr].sort((a,b) => a-b)[Math.ceil(arr.length*pct/100)-1] / 1000;
let total = 0;
for (const runtime of ['node','chromium']) {
  console.log(runtime, 'whole call in ms, p50/p95', meta.variants.join(', '));
  for (const [i, c] of cases.entries()) {
    assert.equal(c.eligible, c.options.length);
    const auto = [0,1,2,1,2].map(min =>
      (c.options.find(([ply]) => ply === c.cursor) ??
       c.options.find(([,k,n]) => !min || (k > 0 && n >= min)) ?? c.options[0])?.[0] ?? 0);
    assert.deepEqual(c.targets, auto);
    const columns = [];
    for (const [j, variant] of meta.variants.entries()) {
      const arr = raw[runtime][i][j];
      assert.equal(arr.length, meta.n);
      assert(arr.every(x => Number.isSafeInteger(x) && x >= 0));
      const delta = arr.map((x,k) => x - raw[runtime][i][0][k]);
      const stats = {p50:q(arr,50),p95:q(arr,95),pairedMedian:q(delta,50),pairedP95:q(delta,95)};
      assert.deepEqual(stats, ms[runtime][c.name][variant]);
      columns.push(stats.p50 + '/' + stats.p95);
      total += arr.length;
    }
    console.log(c.name.padEnd(14), columns.join('  '));
  }
}
assert.equal(total, 2 * meta.observedCallsPerRuntime);
console.log('Verified', total, 'call timings, all targets, order balance and quantiles.');
