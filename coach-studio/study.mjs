import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {Chess, load, san, fenOf, makeUci, parseUci, compareBranches, mateClaim, push, asSan} from './core.mjs'
const data = fs.readFileSync(new URL('./corpus.json',import.meta.url))
const hash = createHash('sha256').update(data).digest('hex')
if (hash!=='42c50dd350b8f7f5fecddffbd7efac9ae5bbae2bb1ffdd7db038b87a8e509f85') throw Error('Unexpected corpus')
const groups = JSON.parse(data)
const full = !process.argv.includes('--fast')
const kinds = full ? ['capture','line','mate','mateNext','any'] : ['capture','line','mate','any']
const counters = () => Object.fromEntries(kinds.map(k=>[k,0]))
const duration = []
const lines = []
const bank = {}
for (const [group, records] of Object.entries(groups)) {
  const counts = {decisions:0,special:0,usable:0,siblings:0,actualCapturable:0,actualCheck:0,
    actualMate:0, actualMatedNext:0,nearest:counters(),found:counters(),recordsWith:counters(),
    exactMate2:0, preservedReplyBrokenMate:0,records:Object.keys(records).length}
  if (!full) delete counts.actualMatedNext
  const byRecord = new Set()
  function collect(p,m,c,id,tail) {
    const t = performance.now()
    const result = compareBranches(p,m,c,full)
    const {special,alternatives,seen} = result
    duration.push(performance.now()-t)
    counts.decisions++
    counts.special+=Number(special)
    counts.actualCapturable+=Number(!!seen.captures.length)
    counts.actualCheck+=Number(seen.check)
    counts.actualMate+=Number(seen.mate)
    if (full) counts.actualMatedNext+=Number(!!seen.mating.length)
    counts.usable+=Number(!!alternatives.length)
    counts.siblings+=alternatives.length
    if (tail?.length===2) {
      const claim = mateClaim(result, ...tail)
      if(claim.observed) {
        counts.exactMate2++
        if (claim.broken.length) counts.preservedReplyBrokenMate++
      }
    }
    for (const key of kinds) {
      const check = a=>key==='any' ? !!a.outcomes.length : a.outcomes.includes(key)
      const best = alternatives.find(check)
      if (!best) continue
      counts.found[key]++
      if (check(alternatives[0])) counts.nearest[key]++
      if (key==='line' && group==='2025-01' && !byRecord.has(key)) lines.push({id,fen:fenOf(p),observed:makeUci(m),candidate:makeUci(c),alternative:makeUci(best.m)})
      byRecord.add(key)
      if (key==='any')continue
      const examples = bank[group+'-'+key] ??= []
      if (examples.length<5 && !examples.some(x=>x.id===id)) examples.push({
        id,fen:fenOf(p),original:[makeUci(m),makeUci(c)],alternative:makeUci(best.m),
        san:[asSan(p,[m,c]),asSan(p,[best.m,c])],
        evidence:[seen,best.variant].map(v=>({
          captures:v.captures.map(makeUci), mate:v.mate, matesNext:v.mating.map(makeUci)
        }))
      })
    }
    return result.active
  }
  for (const [id,record] of Object.entries(records)) {
    byRecord.clear()
    if (group==='puzzles') {
      const [fen, [m,c,...tail]] = record
      collect(load(fen),parseUci(m),parseUci(c),id,tail)
    } else {
      let p = Chess.default()
      let prev
      for (const word of record.split(' ')) {
        const c = san.parseSan(p,word)
        if (!c || !p.isLegal(c)) throw Error('Invalid game '+group+' #'+id+' '+word+' '+fenOf(p))
        if (prev) collect(prev.p,prev.m,c,id)
        prev = {p,m:c}
        p = push(p,c)
      }
    }
    for (const key of byRecord)counts.recordsWith[key]++
  }
  if (group!=='puzzles') { delete counts.exactMate2; delete counts.preservedReplyBrokenMate }
  console.log(JSON.stringify({group,full,...counts}))
}
duration.sort((a,b)=>a-b)
const ms = x=>Number(x.toFixed(4))
const quantile = r=>ms(duration[Math.floor(r*(duration.length-1))])
console.log(JSON.stringify({pairs:duration.length,total_ms:ms(duration.reduce((a,b)=>a+b,0)),
  p50_ms:quantile(.5),p95_ms:quantile(.95),p99_ms:quantile(.99),max_ms:quantile(1)}))
if (process.argv.includes('--examples')) console.log(JSON.stringify(bank))

if (process.argv.includes('--lines')) console.log(JSON.stringify(lines))
