import { readFileSync, writeFileSync } from 'node:fs'
import { EngineService } from '../paper/packages/backend/src/engine/service.ts'
import { createNodeEngine } from '../paper/packages/backend/src/engine/node-engine.ts'
import { EngineTool } from '../paper/packages/backend/src/coach/engine-tool.ts'
import { buildBrief, briefSize } from '../paper/packages/shared/src/coach/brief.ts'
import type { GradedMove } from '../paper/packages/shared/src/analysis.ts'
import { legalMoves, playSan, sanLine } from '../paper/packages/shared/src/chess.ts'
let data: {games:{moves:GradedMove[]}[]} = JSON.parse(readFileSync('../paper/packages/shared/test/fixtures/graded-games.json','utf8'))
const profile = { level: 'casual', rating:null, goals:[],weaknesses:[],notes:[]} as const
const engine = await createNodeEngine(1)
let results:unknown[]=[]
for (const depth of [14,18]){
 const service = new EngineService(async ()=>engine,{depth,multiPv:5})
 for(let [g,i,q] of [[7,20,'I was sure the king had to take. Is the move still bad?'],[6,35,'I thought only the king could take the rook back. Did I miss another capture?']] as const){
   const m = data.games[g]!.moves[i]!
   const facts=await service.factsFor({job:'why',fen:m.fenBefore,moveUci:m.uci, recentMoves:data.games[g]!.moves.slice(0,i).map(p=>p.san),question:q,playerSide:m.side})
   const brief=buildBrief({ ask:facts,profile:{...profile,goals:[],weaknesses:[],notes:[]} })
   const tool = new EngineTool(service,m.fenBefore)
   const checked = await tool.ask({line:[m.san]})
   const answer = JSON.parse(checked.text)
   console.log(JSON.stringify({ depth,game:g+1,move:brief.move,bytes:briefSize(brief),position:brief.fen,legal:answer.legal,candidates:answer.candidates }))
   let afterReply = g===7 ? JSON.parse((await tool.ask({line:[m.san,'Rxf7']})).text) : null
   results.push({ depth,game:g+1,brief,answer,afterReply })
   writeFileSync('deeper.json',JSON.stringify(results,null,2)+'\n')
 }
}
engine.dispose()
