// Time only local EngineTool work on the same valid requests, with in-memory
// engine answers. Run on a quiet host for your own system's measurements.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const dirs = process.argv.slice(2)
if (dirs.length!==2) throw Error('Usage: node timing.mjs BASE FIX')
const apis = await Promise.all(dirs.map(async dir => {
  const module = name => import(pathToFileURL(resolve(dir,'packages/backend/src',name+'.ts')).href)
  return {...await module('engine/service'),...await module('coach/engine-tool')}
}))
const rows = name => readFileSync(new URL('./data/'+name+'.jsonl',import.meta.url),'utf8')
  .trim().split('\n').map(JSON.parse)
const fen = new Map(rows('questions').map(q => [q.id,q.fen]))
const cache = new Map(rows('engine').map(r => [r.fen+'|'+r.pv,{
  fen:r.fen, depth:14,
  lines:r.lines.map(([depth,score,pv]) => ({depth,score,pv:pv.split(' ')}))
}]))
const recorded = rows('work').filter(w => /^R[34]/.test(w.id))
const distinct = new Map()
for (const w of recorded) for (const c of w.calls) {
  if (!c.ok) continue
  if (w.id==='R3-02' && c.query.move==='Bxh2+') continue // now refused
  const query = {...(c.query.line ? {line:c.query.line} : {}),
                 ...(c.query.move ? {move:c.query.move} : {})}
  const args = [fen.get(w.id),query]
  distinct.set(JSON.stringify(args),args)
}
const data = [...distinct.values()]
let state = 39145
function shuffle() {
  for (let i=data.length-1; i>0; i--) {
    state = (Math.imul(state,1664525)+1013904223)>>>0
    const j = state%(i+1)
    const t = data[j]
    data[j] = data[i]
    data[i] = t
  }
}
const round = n => Math.round(n*1000)/1000
function quantile(a,p) { return round(a.toSorted((x,y) => x-y)[Math.ceil(a.length*p)-1]) }
async function run(api) {
  let hits=0, resultBytes=0
  const fetch = async (f,options) => {
    const rec = cache.get(f+'|'+options.multiPv)
    assert(rec && options.depth===14)
    hits++
    return rec
  }
  const times = []
  const cpu = process.cpuUsage()
  for (const [root,query] of data) {
    const t = performance.now()
    const service = new api.EngineService(async () => ({analyse:fetch}),{depth:14,multiPv:5})
    const tool = new api.EngineTool(service,root,{maxQuestions:3})
    const result = await tool.ask(query)
    times.push(performance.now()-t)
    assert(!result.refused)
    resultBytes += Buffer.byteLength(result.text)
  }
  const elapsed = process.cpuUsage(cpu)
  return {cpuMsPerCall:round((elapsed.user+elapsed.system)/1000/data.length),
    medianWallMs:quantile(times,.50),p95WallMs:quantile(times,.95),hits,resultBytes}
}
for (let n=0;n<2;n++) for (const api of apis) await run(api)
const laps = []
for (let lap=0;lap<12;lap++) {
  shuffle()
  const order = lap%2 ? [1,0] : [0,1]
  const row = {first:order[0] ? 'fix' : 'base'}
  for (const i of order) row[i?'fix':'base'] = await run(apis[i])
  assert.equal(row.fix.hits,row.base.hits)
  laps.push(row)
}
console.log(JSON.stringify({node:process.version,unique:data.length,laps},null,2))
