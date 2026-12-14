import {puzzleRows,readLine,legalMoves,playUci,stats,digest,write} from './board.mjs'
const records=[]
for(const p of puzzleRows) {
 const line=readLine(p.fen,p.moves)
 for(let j=1;j<line.length-2;j+=2){
   const [check,block,mate]=line.slice(j,j+3)
   if(!mate.san.endsWith('#'))continue
   const start=performance.now()
   const replies=legalMoves(check.fenAfter).map(uci=>{const r=playUci(check.fenAfter,uci);return {reply:r.san,uci,end:playUci(r.fenAfter,mate.uci)?.san??null}})
   const universal=replies.length>0&&replies.every(r=>r.end?.endsWith('#'))
   const ms=performance.now()-start
   let nodes=0
   const failures=[]
   for(const r of replies){
     if(r.end?.endsWith('#'))continue
     const after=playUci(check.fenAfter,r.uci).fenAfter
     const alternatives=legalMoves(after).flatMap(uci=>{nodes++;const m=playUci(after,uci);return m.san.endsWith('#')?[m.san]:[]})
     failures.push({reply:r.reply,differentMates:alternatives})
   }
   records.push({id:p.id,check:check.san,uci:check.uci,ending:mate.san,replies,universal,branches:replies.length,us:Math.round(1000*ms),otherMovesTested:nodes,failures})
 }
}
const multi=records.filter(r=>r.branches>1)
const summary={positions:records.length,one:records.filter(r=>r.branches===1).length,multi:multi.length,allSame:multi.filter(x=>x.universal).length,needDifferent:multi.filter(x=>!x.universal).length,hasDifferentMatesForEach:multi.filter(x=>!x.universal&&x.failures.every(f=>f.differentMates.length)).length,moreThanThree:multi.filter(x=>x.branches>3).length,verifyingMicroseconds:stats(multi.map(x=>x.us))}
write('closes.json',{summary,records})
console.log(summary,multi.find(x=>!x.universal))
