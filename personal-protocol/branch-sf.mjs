import { readFileSync, writeFileSync } from 'node:fs'
import { allRoots,bankRoots,defaultAll,flag,turns,branch,matching } from './branch-lib.mjs'
import { legalMoves,playUci,sanLine,INITIAL_FEN } from '../paper/packages/shared/src/chess.ts'
import { isSoundGrade, gradeMove } from '../paper/packages/shared/src/grader.ts'
import { EngineService } from '../paper/packages/backend/src/engine/service.ts'
import { createNodeEngine } from '../paper/packages/backend/src/engine/node-engine.ts'
const hero=JSON.parse(readFileSync('../paper/packages/shared/test/fixtures/graded-games.json','utf8')).games[7].moves.slice(0,21)
const hz={prefix:hero.map(p=>p.uci).join(' '),id:'hero'}
const depth=Number(process.argv[2]??10)
const n=Number(process.argv[3]??160)
const queue=[hz,...allRoots().filter(bankRoots).sort((a,b)=>a.id.localeCompare(b.id)).slice(0,n)]
const stockfish=await createNodeEngine(1)
const app=new EngineService(async()=>stockfish,{depth,multiPv:5})
const outcome={stats:{},hero:{},n,depth}
for(const [i,row] of queue.entries()){
 const obj=turns(row)
 const {fen,prev,actual,original}=obj
 const sf=await app.analyse(fen)
 const best=sf.lines[0]?.score
 const ans=sf.lines.map((line,j)=>{
  const played=playUci(fen,line.pv[0]);const grade=gradeMove({best,played:line.score,isTopMove:j===0,givesMate:played.san.endsWith('#')}).grade
  return {uci:played.uci,san:played.san,grade}
 })
 const listed=ans.map(c=>c.uci), sound=ans.filter(c=>isSoundGrade(c.grade)).map(c=>c.uci)
 const opts=legalMoves(fen).map(u=>branch(obj,u)).filter(Boolean)
 const result={fen,actual:actual.san,listed:ans,original:[...original.replies],options:{}}
 for(const d of defaultAll.filter(d=>original.applicable[d])){
   const saved=matching(obj,opts,d)
   if(i===0){
     result.options[d]={free:saved.map(b=>playUci(fen,b.uci).san),strict:saved.filter(b=>b.strict).map(b=>playUci(fen,b.uci).san),sound:saved.filter(b=>sound.includes(b.uci)).map(b=>playUci(fen,b.uci).san)}
     continue
   }
   const hits=outcome.stats[d]??={n:0,free:0,listed:0,sound:0,one:0,strict:0}
   hits.n++
   if(saved.length)hits.free++
   if(saved.some(o=>listed.includes(o.uci)))hits.listed++
   if(saved.some(o=>sound.includes(o.uci)))hits.sound++
   if(saved.some(o=>sound.includes(o.uci)&&o.exact))hits.one++
   if(saved.some(o=>sound.includes(o.uci)&&o.strict))hits.strict++
 }
 if(i===0){outcome.hero=result;console.log(JSON.stringify(result))}
 if(i%50===0){console.log(i,'boards');writeFileSync('branch-depth'+depth+'.json',JSON.stringify(outcome,null,2)+'\n')}
}
console.table(outcome.stats)
writeFileSync('branch-depth'+depth+'.json',JSON.stringify(outcome,null,2)+'\n')
stockfish.dispose()
