import { readFileSync, writeFileSync } from 'node:fs'
import { allRoots } from './branch-lib.mjs'
import { legalMoves,playUci,sanLine,INITIAL_FEN,playLine } from '../paper/packages/shared/src/chess.ts'
import { isSoundGrade,gradeMove } from '../paper/packages/shared/src/grader.ts'
import { EngineService } from '../paper/packages/backend/src/engine/service.ts'
import { createNodeEngine } from '../paper/packages/backend/src/engine/node-engine.ts'
import { briefCandidates,explained } from '../paper/packages/shared/src/coach/brief.ts'
const roots=new Map(allRoots().map(r=>[r.id,r]))
let ids=process.argv.slice(2)
if(!ids.length)ids=['5632f01c88721ed5','df6d09934997b2c8','25ad64b6cfe97ad5','f74b3d4b0a330fda','f62adeaddd31e006','92853f2656551dcc','066d98771f8e7caf','ccb5a7d925313855']
const depths=[14,18]
const stockfish=await createNodeEngine(1)
const results=[]
for(let depth of depths){
 const app=new EngineService(async()=>stockfish,{depth,multiPv:5})
 for(const id of ids){
   const r=roots.get(id)
   const moves=r.prefix.split(' ')
   const actual=r.next.split(' ')
   const [last]=playLine(INITIAL_FEN,moves).slice(-1)
   const {move,replies}=await app.grade(last.fenBefore,last.uci,moves.length)
   const board=last.fenAfter
   const main=briefCandidates(board,replies,5,c=>explained(board,c.uci,c.pv.slice(1),c.score))
   const after=[]
   if(r.rookStatus&&r.rookStatus.move===actual[0]){
     const rook=await app.grade(board,r.rookStatus.move)
     after.push(...briefCandidates(rook.move.fenAfter,rook.replies,5,c=>explained(rook.move.fenAfter,c.uci,c.pv.slice(1),c.score)))
   }
   const metrics={depth,id,bishop:move.grade,best:move.candidates[0].san,game:sanLine(board,actual),main,...(after.length?{after}:{})}
   console.log(depth,id,metrics.bishop,metrics.game.join(' '),'|',main.map(m=>m.san+' '+m.grade+' '+m.evaluation+' '+m.line).join(' | '))
   results.push(metrics)
   writeFileSync('cases'+(process.argv.length>2?'-additional':'')+'.json',JSON.stringify(results,null,2)+'\n')
 }
}
stockfish.dispose()
