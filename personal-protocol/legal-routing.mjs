// Experimental replay, never connects to a model or imports product data.
// Route examples here are author-selected, then the existing EngineTool supplies its facts.
import {readFileSync,writeFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {legalMoves,playLine,INITIAL_FEN,playUci} from '../paper/packages/shared/src/chess.ts'
import {readLine} from '../paper/packages/shared/src/coach/explain.ts'
import {EngineService} from '../paper/packages/backend/src/engine/service.ts'
import {createNodeEngine} from '../paper/packages/backend/src/engine/node-engine.ts'
import {EngineTool} from '../paper/packages/backend/src/coach/engine-tool.ts'
import {buildBrief,briefSize} from '../paper/packages/shared/src/coach/brief.ts'
const moves=JSON.parse(readFileSync('../paper/packages/shared/test/fixtures/graded-games.json','utf8')).games[7].moves.slice(0,21)
const stockfish=await createNodeEngine(1)
const profile={level:'casual',rating:null,goals:[],weaknesses:[],notes:[]}
let searches=0
const sf={analyse:async(...args)=>{searches++;return stockfish.analyse(...args)}}
const record=[]
const routes=[
 {key:'other',line:['Bxf7+'],words:'I thought the king was the only piece that could take.'},
 {key:'exceptKing',line:['Bxf7+'],words:'I thought the king had to take. It had no other legal reply.'},
 {key:'stay',line:['Bxf7+'],words:'I was sure I had forced the king to move.'},
 {key:'take',line:['Bxf7+','Rxf7'],words:'I saw the rook capture and figured I could take it straight back.'}
]
const direct=({total:n,king:k,takeLast:t,kingTakeLast:c})=>({other:t-c,exceptKing:n-c,stay:n-k,take:t})
for(const {key,line,words} of routes){
 const source=moves.at(-1)
 const app=new EngineService(async()=>sf,{depth:14,multiPv:5})
 const initial=searches
 const info=await app.factsFor({job:'why',fen:source.fenBefore,moveUci:source.uci,recentMoves:moves.slice(0,-1).map(m=>m.san),playerSide:source.side,question:words})
 const brief=buildBrief({ask:info,profile})
 const existing=searches-initial
 const tool=new EngineTool(app,source.fenBefore)
 const ask={line}
 const answered=await tool.ask(ask)
 assert(!answered.refused)
 const answer=JSON.parse(answered.text)
 const found=direct(answer.legal)[key]
 const board=answer.fen
 const lastSq=(line.length===1?source.uci:brief.replies[0].uci).slice(2,4)
 const fitting=legalMoves(board).flatMap(u=>readLine(board,[u])).filter(m=>{
   const k=m.role==='king',t=m.capturedAt===lastSq
   if(key==='other')return !k&&t
   if(key==='exceptKing')return !(k&&t)
   if(key==='stay')return !k
   if(key==='take')return t
 })
 assert.equal(fitting.length,found)
 const witnesses=answer.candidates.filter(c=>fitting.some(m=>m.uci===c.uci))
 const delta=searches-initial-existing
 const first=witnesses[0]
 const addition={test:key,count:found,...(first?{example:first.san}:{})}
 const metric={query:{...ask,test:key},briefChars:briefSize(brief),engineQuestions:tool.questions,existing,delta,legal:answer.legal,
   confirmed:found,gradedWitnesses:witnesses.map(m=>({san:m.san,grade:m.grade})),addedChars:JSON.stringify({...answer,proof:addition}).length-answered.text.length}
 console.log(JSON.stringify(metric))
 record.push(metric)
}
writeFileSync('route-receipt.json',JSON.stringify(record,null,2)+'\n')
stockfish.dispose()
