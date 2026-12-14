// Recompute the compact corpus records from three checkouts. No engine or model.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'

const args = process.argv.slice(2)
if (args.length !== 3) throw Error('Usage: node corpus.mjs REVISION PIN FIX')
const [early, interim, fix] = await Promise.all(args.map(dir =>
  import(pathToFileURL(resolve(dir,'packages/shared/src/coach/explain.ts')).href)))
const data = name => readFileSync(new URL('./data/'+name,import.meta.url))
const rows = gunzipSync(data('depth14.jsonl.gz')).toString('utf8').trim().split('\n').map(JSON.parse)
const examples = data('material.jsonl').toString('utf8').trim().split('\n').map(JSON.parse)
let subset = 0, updated = 0, wording = 0, eligible = 0
function inspect(api, fen, plies, score) {
  const side = fen.split(' ')[1] === 'w' ? 'white' : 'black'
  const out = api.lineOutcome(side,plies,score)
  const stated = !out.mate && api.worthSaying(out,fen,score)
  return {
    n:out.line.length, status:out.mate ? 'mate' : stated ? 'eligible' : 'omitted',
    roles:[out.gains,out.losses], promotions:out.promotions ?? [], net:out.gain,
    text:stated ? api.describeOutcome(out) : null
  }
}
for (const row of rows) {
  const {fen,score,n,status} = row
  const pv = row.pv.split(' ')
  const plies = fix.readLine(fen,pv)
  assert.equal(plies.length,pv.length)
  const [a,b,c] = [early,interim,fix].map(api => inspect(api,fen,plies,score))
  for (const sample of [a,b,c]) {
    assert.equal(sample.n,n)
    assert.equal(sample.status,status)
    if (status !== 'mate') assert.equal(sample.net,row.net)
  }
  if (status !== 'mate') {
    assert.deepEqual(a.roles,row.early ?? row.interim ?? row.roles)
    assert.deepEqual(b.roles,row.interim ?? row.roles)
    assert.deepEqual(c.roles,row.roles)
    assert.deepEqual(c.promotions,row.promoted ?? [])
  }
  const facts = fix.moveFacts(fen,pv[0],pv.slice(1))
  const threats = facts.flatMap(f => f.kind==='leaves' ? [f.loose] : f.kind==='attacks' ? f.targets : [])
  assert.deepEqual(threats,row.threats ?? [])
  const initial = early.moveFacts(fen,pv[0],pv.slice(1)).map(f => early.describeFact(f))
  if (JSON.stringify(initial)!==JSON.stringify(facts.map(f => fix.describeFact(f)))) {
    assert(threats.some(t => t.guard))
    wording++
  }
  if (status !== 'eligible') continue
  eligible++
  if (!row.early && !pv.slice(0,n).some(u => u.length>4)) continue
  const example = {fen,prefix:pv.slice(0,n).join(' '),before:a.roles,after:b.roles}
  if (b.text !== c.text) {
    updated++
    Object.assign(example,{interimText:b.text,finalText:c.text})
  }
  assert.deepEqual(example,examples[subset++])
}
assert.deepEqual([rows.length,eligible,subset,updated,wording],[12772,1481,examples.length,11,113])
console.log({cases:rows.length,eligible,examples:subset,changedPromotionText:updated,guardWording:wording})
