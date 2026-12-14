import {occ,puzzleRows,playUci,readLine,buildBrief,userPrompt,SYSTEM_PROMPT,engineToolPrompt,write} from './board.mjs'
import assert from 'node:assert/strict'
const {EngineService}=await occ('packages/backend/src/engine/service.ts')
const {createNodeEngine}=await occ('packages/backend/src/engine/node-engine.ts')
const {EngineTool}=await occ('packages/backend/src/coach/engine-tool.ts')
const p=puzzleRows.find(x=>x.id==='F8NkT'),[first,second]=readLine(p.fen,p.moves)
const sf=await createNodeEngine(1)
let calls=0
const depth=14,engine=new EngineService(async()=>({analyse:(...args)=>{calls++;return sf.analyse(...args)}}),{depth,multiPv:5})
const req={job:'why',fen:second.fenAfter,recentMoves:[first.san,second.san],playerSide:'black',moveUci:'g7f6',question:'How can gxf6 be Good if I get mated immediately?'}
const a=performance.now(),ask=await engine.factsFor(req),b=performance.now(),base=calls
const brief=buildBrief({ask,profile:{level:'casual',goals:[],weaknesses:[],notes:[]}})
const tool=new EngineTool(engine,req.fen),probe={move:'Bxf6'}
const further=await tool.ask(probe),c=performance.now()
const result={settings:{depth,multiPv:5,threads:1},assumptions:'No Maia, provider wrapper, tool schema or prior Profile entries. Text character counts only.',brief,tool:{question:probe,answer:tool.calls[0].answer},calls:{before:base,tool:calls-base},ms:{before:Math.round(b-a),tool:Math.round(c-b)},chars:{system:SYSTEM_PROMPT.length,toolPrompt:engineToolPrompt(3).length,user:userPrompt(brief).length,brief:JSON.stringify(brief).length,oneToolOutput:further.text.length}}
assert.equal(brief.move.grade,'Good')
assert.equal(brief.replies[0].san,'Qh7#')
write('context.json',result)
console.log(JSON.stringify({...result,tool:undefined},null,2))
process.exit(0)
