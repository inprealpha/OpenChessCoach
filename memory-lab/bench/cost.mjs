// Synthetic timings for cached history only. No inference or network.
import { readFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import { strict as assert } from 'node:assert'
import { compile, adjust } from './adjust.mjs'

const input = readFileSync(0)
const data = JSON.parse(input)
const rows = data.rows.map(r => ({ ...r, prior: new Map(Object.entries(r.prior)) }))
const queries = data.queries.map(x => new Map(Object.entries(x)))
const all = compile(rows, 'test')
const less = compile(rows.slice(1), 'test')
assert.throws(() => compile([...rows,rows[0]], 'test'))
assert.equal(compile(rows,'changed'),null)
assert.equal(adjust(queries[0], all, 'changed'),queries[0])
assert.equal(adjust(queries[0], compile([], 'test'), 'test'),queries[0])
let error = 0
for (const [j, profile] of [all,less].entries()) {
  for (const [index,q] of queries.entries()) {
    const output = adjust(q,profile,'test')
    assert.equal(output.size,q.size)
    for (const [m,p] of output) error = Math.max(error, Math.abs(p-data.answers[j][index][m]))
  }
}
assert(error < 1e-10)
let checksum = 0
function timing(fn,repeats,batches) {
  let samples = []
  for (let i=0;i<batches+30;i++) {
    const start = performance.now()
    for (let j=0;j<repeats;j++) checksum += fn(j % queries.length)
    const elapsed = (performance.now()-start)/repeats
    if (i>=30) samples.push(elapsed)
  }
  samples.sort((a,b)=>a-b)
  return { p50_ms:samples[Math.floor(batches*.5)], p95_ms:samples[Math.floor(batches*.95)], batches, repeats }
}
const score = timing(j=>adjust(queries[j],all,'test').values().next().value,128,200)
const rebuild = timing(()=>compile(rows,'test').expected.size, 8,100)
assert(checksum>0)
process.stdout.write(JSON.stringify({
  synthetic:true, node:process.version, observations:rows.length, trials:queries.length,
  mean_legal_options:queries.reduce((s,m)=>s+m.size,0)/queries.length,
  max_absolute_error:error, observation_bytes:Buffer.byteLength(JSON.stringify(data.rows)),
  cached_reweight:score, rebuild
}))
