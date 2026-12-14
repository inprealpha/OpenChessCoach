import {puzzleRows,occ,playUci,buildBrief,render,gradeMove,write,stats} from './board.mjs'
import {readFileSync} from 'node:fs'
const {EngineService}=await occ('packages/backend/src/engine/service.ts')
const {createNodeEngine}=await occ('packages/backend/src/engine/node-engine.ts')
const {EngineTool}=await occ('packages/backend/src/coach/engine-tool.ts')
const depth=Number(process.env.DEPTH??10)
const ids=process.argv.slice(2)
const records=JSON.parse(readFileSync('rows.json','utf8')).filter(r=>r.first&&!r.terminal&&(!ids.length?['g7f6','g2f3'].includes(r.uci)&&r.to.role==='knight'&&r.from.role==='pawn':ids.includes(r.id)))
let searches=0
const sf=await createNodeEngine(1)
const engine=new EngineService(async()=>({analyse:(...args)=>{searches++;return sf.analyse(...args)}}),{depth,multiPv:5})
const out=[]
for(const row of records){
 const {fen,id,uci,from,to}=row
 const p=puzzleRows.find(x=>x.id===id)
 const root=playUci(p.fen,p.moves[0]).fenAfter
 const san=playUci(root,p.moves[1]).san
 const query=from.role==='pawn'?from.square[0]+'x'+to.square:({king:'K',queen:'Q',rook:'R',knight:'N',bishop:'B'})[from.role]+'x'+to.square
 const question='After '+san+', why can’t I take with the '+from.role+' on '+from.square+'?'
 const start=performance.now(),n=searches
 const tool=new EngineTool(engine,root)
 const asked=await tool.ask({line:[san],move:playUci(fen,uci)?.san??query})
 const answer=tool.calls[0].answer
 const record={id,uci,depth,fen,root,san,status:row.status,question,appAskEngine:{refused:asked.refused,searches:searches-n,ms:Math.round(performance.now()-start),chars:asked.text.length,...(asked.refused?{text:asked.text}:{move:answer.move,top:answer.candidates[0]})},render:render(row)}
 if(!asked.refused)record.grade=answer.move.grade
 out.push(record)
 console.log(id,uci,question,row.status,record.grade??'n/a',record.appAskEngine.ms,record.appAskEngine.searches,answer?.move.line??asked.text)
}
const name='engine-'+depth+'-'+(ids.length?ids.join('-'):'pawns')+'.json'
write(name,{settings:{depth,multiPv:5,threads:1},totalSearches:searches,records:out})
process.exit(0)
