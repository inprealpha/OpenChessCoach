import {dataset,puzzleRows,readLine,legalMoves,playUci,buildBrief,write,occ,turnOf,gradeMove,outcomeOf} from './board.mjs'
import assert from 'node:assert/strict'
const {EngineService}=await occ('packages/backend/src/engine/service.ts')
const {createNodeEngine}=await occ('packages/backend/src/engine/node-engine.ts')
const {candidatesFrom}=await occ('packages/shared/src/analysis.ts')
const {briefCandidates,explained}=await occ('packages/shared/src/coach/brief.ts')
const depth=Number(process.env.DEPTH??10)
let searches=0
const sf=await createNodeEngine(1)
const engine=new EngineService(async()=>({analyse:(...args)=>{searches++;return sf.analyse(...args)}}),{depth,multiPv:5})
const p=puzzleRows.find(x=>x.id==='F8NkT')
const [played,reply,block,mate]=readLine(p.fen,p.moves)
function allDefenses(rootMove){
 const first=playUci(p.fen,rootMove), threat=playUci(first.fenAfter,reply.uci)
 if(!threat)return {first:first.san,threat:false,defenses:[],universal:false}
 const defenses=legalMoves(threat.fenAfter).map(uci=>{
   const response=playUci(threat.fenAfter,uci)
   const end=playUci(response.fenAfter,mate.uci)
   return {reply:response.san,uci,continuation:end?.san??null,mate:end&&outcomeOf(end.fenAfter)?.reason==='checkmate'||false}
 })
 return {first:first.san,threat:threat.san,defenses,universal:defenses.length>0&&defenses.every(x=>x.mate)}
}
const start=performance.now()
const before=await engine.grade(p.fen,played.uci)
const after=await engine.grade(played.fenAfter,reply.uci)
const pack=(m,fen)=>briefCandidates(fen,m.candidates,5,c=>explained(fen,c.uci,c.pv.slice(1),c.score))
const prior=pack(before.move,p.fen)
const response=pack(after.move,played.fenAfter)
const escapes=briefCandidates(reply.fenAfter,after.replies,5,c=>explained(reply.fenAfter,c.uci,c.pv.slice(1),c.score))
const checked=performance.now()
const alternatives=prior.map(c=>({grade:c.grade,...allDefenses(c.uci)}))
const actual=allDefenses(played.uci)
const boardMs=performance.now()-checked
assert(actual.universal)
assert.equal(actual.defenses.length,3)
for(const x of actual.defenses){
 const c=escapes.find(y=>y.uci===x.uci)
 assert.equal(c?.line,x.continuation)
}
const direct=await engine.grade(reply.fenAfter,'g7f6')
const out={depth,searches,fen:p.fen,actualBefore:before.move.grade,actualAfter:after.move.grade,grade:direct.move.grade,prior,response,escapes,actual,alternatives,initialEngineMs:Math.round(checked-start),boardMs}
write('rewind-'+depth+'.json',out)
console.log(JSON.stringify({depth,searches,first:out.actualBefore,answer:out.actualAfter,grade:out.grade,actual,prior,escapes,alternatives:alternatives.map(x=>({...x,defenses:undefined,ways:x.defenses.length,avoids:x.defenses.filter(x=>!x.mate).map(y=>y.reply)})),boardMs},null,2))
process.exit(0)
