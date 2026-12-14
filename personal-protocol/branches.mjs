import { writeFileSync } from 'node:fs'
import { allRoots,bankRoots,defaultAll,flag,turns,branch,matching } from './branch-lib.mjs'
import { legalMoves,playUci,positionFromFen,INITIAL_FEN,playLine } from '../paper/packages/shared/src/chess.ts'
const rows=allRoots().filter(bankRoots)
const stats={}, examples={}, sampled=[]
for(const row of rows){
 const obj=turns(row)
 const {fen,base,mv,original}=obj
 const variants=legalMoves(fen).map(u=>branch(obj,u)).filter(Boolean)
 const prior=playLine(INITIAL_FEN,row.prefix.split(' ').slice(0,-3)).at(-1)?.fenAfter??INITIAL_FEN
 let earlier=flag(positionFromFen(prior),mv)
 const eligible=defaultAll.filter(d=>original.applicable[d])
 let any=false,strict=false
 for(const d of eligible){
   const compatible=matching(obj,variants,d)
   const exact=compatible.filter(a=>a.exact)
   const controlled=exact.filter(a=>a.strict)
   const fromPrior=earlier?.applicable[d]&&earlier.value[d]!==original.value[d]
   const pool=stats[d]??={n:0,earlier:0,free:0,quiet:0,exact:0,strict:0}
   pool.n++
   if(compatible.length){pool.free++;any=true}
   if(compatible.some(a=>a.quiet))pool.quiet++
   if(exact.length)pool.exact++
   if(controlled.length){pool.strict++;strict=true}
   if(fromPrior)pool.earlier++
   if(controlled.length>0 && row.san==='Bxf7+'&&row.prefix.split(' ').length<25){
     const x=examples[d]??=[]
     if(x.length<5)x.push({id:row.id,options:controlled.slice(0,5).map(a=>a.uci)})
   }
 }
 sampled.push({id:row.id,any,strict})
}
console.table(stats)
let data={total:rows.length,any:sampled.filter(x=>x.any).length,strict:sampled.filter(x=>x.strict).length}
console.log(data)
writeFileSync('branches.json',JSON.stringify({data,stats,examples},null,2)+'\n')
