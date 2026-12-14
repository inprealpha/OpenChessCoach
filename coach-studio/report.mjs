import fs from 'node:fs'
import {load,asSan} from './core.mjs'
const read = name=>JSON.parse(fs.readFileSync(new URL(name,import.meta.url)))
const reserve = process.argv[2]==='--reserve'
const lines = read(reserve?'transfer.json':'lines.json')
const sf = read(reserve?'transfer-audit.json':'audit.json')
const maia = read(reserve?'transfer-maia.json':'maia.json')
const reliable = r=>['covered','exposed'].every(side=>['optimum','reply'].every(k=>
  r[side][k].unit==='cp' && r[side][k].exactPV))
const both = sf.filter(r=>r.budget===4096 && r.pass && sf.some(t=>t.id===r.id && t.budget===1024 && t.pass))
const strict = both.filter(r=>sf.filter(t=>t.id===r.id).every(reliable))
for(const budget of [1024,4096]) {
  const rows = sf.filter(r=>r.budget===budget)
  console.log({budget,checked:rows.length,pass:rows.filter(r=>r.pass).length,
    reliablePass:rows.filter(r=>r.pass&&reliable(r)).length})
}
console.log({passBoth:both.length,strict:strict.length})
for(const [name,sample] of [['all',maia],['strict',maia.filter(x=>strict.some(t=>t.id===x.id))]]) {
  console.log(name,{n:sample.length,
    alternativeTop3:sample.filter(r=>r.alternative.rank<=3).length,
    alternativeAbove1pct:sample.filter(r=>r.alternative.p>=.01).length,
    candidateBothAbove5pct:sample.filter(r=>Math.min(r.covered.p,r.exposed.p)>=.05).length,
    exposedTop3:sample.filter(r=>r.exposed.rank<=3).length,
    commonOnBothWithPlausiblePrior:sample.filter(r=>Math.min(r.covered.p,r.exposed.p)>=.05&&r.alternative.p>=.01).length})
}
for (const r of strict) {
  const item = lines.find(l=>l.id===r.id)
  const p = load(item.fen)
  const m = maia.find(t=>t.id===r.id)
  console.log({id:r.id,covered:asSan(p,[r.covered.prior,item.candidate]),
    exposed:asSan(p,[r.exposed.prior,item.candidate,r.exposed.reply.best]),
    cost:[r.covered.loss,r.exposed.loss],
    percent:[m.alternative.p,m.covered.p,m.exposed.p,m.capture[0].p].map(x=>+(100*x).toFixed(3))})
}
