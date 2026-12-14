// Offline authored claim: “When Nf6+ lands, can Black's g-pawn take?”
// Generate legal and illegal counterexamples, with and without immediate mate.
// An exact, finite game over deliberately simplified answer patterns. No human outcome data.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {legalMoves,playUci,stats,write,digest,puzzleRows} from './board.mjs'
const load=name=>JSON.parse(readFileSync(name+'.json'))
const records=load('rows').filter(x=>!x.terminal&&x.first&&x.uci==='g7f6'&&x.from.role==='pawn'&&x.to.role==='knight'&&x.preceding.at(-1)==='Nf6+')
const cases=[]
for(const r of records){
 const start=performance.now()
 const replies=legalMoves(r.fen).map(uci=>{
    const move=playUci(r.fen,uci)
    const moves=legalMoves(move.fenAfter)
    const mate=moves.map(u=>playUci(move.fenAfter,u)).filter(m=>m.san.endsWith('#')).map(m=>m.san)
    return {uci,san:move.san,mate,moves:moves.length}
 })
 const legal=replies.find(d=>d.uci===r.uci)
 const mateEveryReply=replies.length>0&&replies.every(d=>d.mate.length>0)
 const kind=!legal?(r.status==='new line'?'pin':'second_check'):legal.mate.length?'mate':'legal'
 assert.equal(Boolean(legal),r.status==='legal')
 assert.equal(mateEveryReply,kind!=='legal') // only for this set, not generally true!
 cases.push({kind,id:r.id,fen:r.fen,uci:r.uci,replies,mateEveryReply,us:Math.round(1000*(performance.now()-start))})
}
const order=['legal','mate','pin','second_check']
const kindOf=id=>cases.find(r=>r.id===id).kind
assert.equal(new Set(cases.map(c=>puzzleRows.find(p=>p.id===c.id).gameUrl.split('/')[3])).size,cases.length)
assert.equal(new Set(cases.map(c=>c.fen.split(' ').slice(0,4).join(' '))).size,cases.length)
// The observations below are synthetic answer patterns, never diagnoses.
// Rows can be read as sets of responses predicted “yes” to “Is that legal?”.
const patterns={
  legalRule:['legal','mate'],
  overlooksRemainingCheck:['legal','mate','second_check'],
  overlooksPin:['legal','mate','pin'],
  alwaysYes:order,
  confusesMateWithIllegal:['legal'],
  alwaysNo:[]
}
const names=Object.keys(patterns)
const predicted=(hypothesis,kind)=>patterns[hypothesis].includes(kind)
const round=x=>Math.round(100000*x)/100000
const add=(a,b)=>a+b
const total=w=>w.reduce(add,0)
const finish=w=>({correct:Math.max(...w),cost:0,tree:names[w.indexOf(Math.max(...w))]})
function simulate({weights,noise,limit=3,mode='adaptive'}){
 const update=(w,q,y)=>w.map((v,i)=>v*(predicted(names[i],q)===y?1-noise:noise))
 function branch(w,remaining,steps,orderFixed=false){
  if(!steps||!remaining.length||!total(w))return finish(w)
  const rest=q=>{const next=[...remaining];next.splice(next.indexOf(q),1);return next}
  const actions=orderFixed?remaining.slice(0,1):[...new Set(remaining)]
  let best=finish(w)
  for(const q of actions){
   const yes=branch(update(w,q,true),rest(q),steps-1,orderFixed)
   const no=branch(update(w,q,false),rest(q),steps-1,orderFixed)
   const score={correct:yes.correct+no.correct,cost:total(w)+yes.cost+no.cost,tree:{q,yes:yes.tree,no:no.tree}}
   if(orderFixed||score.correct>best.correct+1e-8||Math.abs(score.correct-best.correct)<1e-8&&score.cost<best.cost-1e-8)best=score
  }
  return best
 }
 if(mode==='adaptive')return branch(weights,order,limit)
 if(mode==='adaptiveRepeat')return branch(weights,cases.map(c=>c.kind),limit)
 const fixed=(kinds)=>{
   const terminal=(w,seq)=>{
     if(!seq.length)return Math.max(...w)
     const [q,...more]=seq
     return terminal(update(w,q,true),more)+terminal(update(w,q,false),more)
   }
   return {correct:terminal(weights,kinds),cost:kinds.length,tree:kinds}
 }
 const groups=['random','fixedRepeat'].includes(mode)?cases.map(x=>x.id):order
 const combinations=(seq,len)=>len===0?[[]]:seq.flatMap((v,i)=>combinations(seq.slice(i+1),len-1).map(r=>[v,...r]))
 const sets=combinations(groups,limit).map(group=>fixed(['random','fixedRepeat'].includes(mode)?group.map(kindOf):group))
 if(mode==='random')return {correct:sets.map(s=>s.correct).reduce(add,0)/sets.length,cost:limit,sequences:sets.length}
 return sets.sort((a,b)=>b.correct-a.correct)[0]
}
const policies=[]
for(const confident of [false,true])for(const noise of [0,0.1,0.2]){
 const weights=confident?[.5,.1,.1,.1,.1,.1]:names.map(()=>1/names.length)
 const table={}
 for(const [label,mode,limit] of [['random3','random',3],['bestFixed3','fixed',3],['adaptive3','adaptive',3],['bestFixed3AllowRepeatedTypes','fixedRepeat',3],['adaptive3AllowRepeatedTypes','adaptiveRepeat',3],['allFour','fixed',4]]){
   const r=simulate({weights,noise,mode,limit})
   table[label]={matchedPattern:round(r.correct),questions:round(r.cost),...(r.sequences?{subsets:r.sequences}:{policy:r.tree})}
 }
 policies.push({prior:confident?'50% on legalRule':'uniform',noise,table})
}
const result={scope:'Finite exploration using six authored answer patterns. This identifies patterns in a toy model, not misconceptions or learning. No blind data, people, Maia or language-model provider.',prompt:'White just played Nf6+. Can Black’s pawn on g7 legally take the knight?',counts:digest(cases.map(c=>c.kind)),uniqueSources:cases.length,replyBranches:cases.flatMap(x=>x.replies).length,movesChecked:cases.flatMap(x=>x.replies).map(x=>x.moves).reduce(add,0),proofTimeMicroseconds:stats(cases.map(c=>c.us)),patterns,policies,cases}
assert.equal(policies[0].table.adaptive3.matchedPattern,1)
assert(policies[0].table.bestFixed3.matchedPattern<1)
assert.equal(policies[0].table.allFour.matchedPattern,1)
write('discovery.json',result)
console.log(JSON.stringify({...result,patterns:undefined,cases:undefined,policies:policies.map(p=>({...p,table:Object.fromEntries(Object.entries(p.table).map(([k,v])=>[k,[v.matchedPattern,v.questions]]))}))},null,1))
console.log(JSON.stringify(policies[0].table.adaptive3))
