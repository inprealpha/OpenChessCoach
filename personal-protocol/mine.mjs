import { writeFileSync } from 'node:fs'
import { Chess } from '../paper/node_modules/chessops/dist/esm/chess.js'
import { parseSan, makeSanAndPlay } from '../paper/node_modules/chessops/dist/esm/san.js'
import { makeFen } from '../paper/node_modules/chessops/dist/esm/fen.js'
import { makeSquare, makeUci, parseSquare } from '../paper/node_modules/chessops/dist/esm/util.js'
import { scores, teaching, placement, fingerprint } from './corpus.mjs'
import { legalMoves, playUci, positionKey, turnOf, playLine, INITIAL_FEN } from '../paper/packages/shared/src/chess.ts'

const {excluded,counts}=teaching()
console.log('Excluded',counts)
const tally={}, sides={},replySets={}, roots=[], seen=new Set()
const incr=(obj,key,v=1)=>obj[key]=(obj[key]??0)+v
const timed=performance.now()
let scored=0
for await (const {ordinal,moves} of scores()) {
 incr(tally,'games')
 incr(tally,'plies',moves.length)
 let indexed=moves.map((m,i)=> (m==='Bxf7+'&&i%2===0 || m==='Bxf2+'&&i%2===1)? i : -1).filter(i=>i>=0)
 if(!indexed.length)continue
 const indices=new Set(indexed)
 const board=Chess.default()
 const events=[]
 const ucis=[]
 for(let i=0;i<Math.min(moves.length,indexed.at(-1)+6);i++){
   const token=moves[i]
   const move=parseSan(board,token)
   if(!move){incr(tally,'badGame');break}
   const u=makeUci(move)
   const start=indices.has(i)?makeFen(board.toSetup()):null
   const piece=indices.has(i)?board.board.get(move.to):null
   const san=makeSanAndPlay(board,move)
   ucis.push(san.startsWith('O-O')?u.slice(0,2)+(san.startsWith('O-O-O')?'c':'g')+u[1]:u)
   if(!indices.has(i))continue
   if(san!==token)throw Error('Unexpected notation at '+ordinal)
   const side=sides[san]??={}
   incr(side,'events')
   const fen=makeFen(board.toSetup())
   const key=positionKey(fen)
   const replies=legalMoves(fen).map(uci=>playUci(fen,uci))
   const takers=replies.filter(r=>r.uci.slice(2,4)===u.slice(2,4))
   const king=takers.filter(r=>r.san.startsWith('K'))
   const nonking=takers.filter(r=>!r.san.startsWith('K'))
   const escapes=replies.filter(r=>r.san.startsWith('K')&&!r.san.includes('x'))
   const rook=replies.filter(r=>r.san.startsWith('R')&&r.uci.slice(2,4)===u.slice(2,4))
   const controlled=board.board.kingOf(board.turn)
   const adjacent=Math.max(Math.abs(controlled%8-move.to%8),Math.abs((controlled>>3)-(move.to>>3)))===1
   const kingAt=makeSquare(controlled)
   const role=piece?.role
   incr(side,'captured '+role)
   if(adjacent)incr(side,'adjacentKing')
   if(takers.length)incr(side,'canTake')
   if(takers.length===replies.length)incr(side,'mustTake')
   if(king.length)incr(side,'kingTake')
   if(king.length&&nonking.length===0)incr(side,'onlyKingCanTake')
   if(king.length===replies.length)incr(side,'kingMustTake')
   if(king.length&&!nonking.length&&escapes.length)incr(side,'onlyKingCanTakeButNotForced')
   if(replies.every(r=>r.san.startsWith('K')))incr(side,'kingMustMove')
   if(rook.length)incr(side,'rookTake')
   if(rook.some(r=>r.san===moves[i+1]))incr(side,'playedRookTake')
   const profile=replies.map(r=>r.san).sort().join(' ')
   incr(replySets,san+' : '+profile)
   let rookStatus=null
   if(rook.length===1) {
     const rr=rook[0]
     const takes=legalMoves(rr.fenAfter).filter(r=>r.slice(2,4)===u.slice(2,4))
     rookStatus={move:rr.uci,takes}
     incr(side,takes.length?'canRecaptureRook':'noRecaptureRook')
     if(moves[i+1]===rr.san)incr(side,takes.length?'playedRookCanRecapture':'playedRookNoRecapture')
   }
   if(excluded.has(placement(fen))||excluded.has(placement(start))){incr(side,'overlap');continue}
   if(seen.has(key)){incr(side,'duplicate');continue}
   seen.add(key)
   incr(side,'uniqueEligible')
   if(role==='pawn'&&adjacent)incr(side,'adjacentPawnUnique')
   events.push({i,san,key,profile,kingAt,role,rookStatus})
 }
 for(const {i,san,key,profile,kingAt,role,rookStatus} of events){
  const prefix=ucis.slice(0,i+1)
  const history=playLine(INITIAL_FEN,prefix)
  if(history.length!==prefix.length||positionKey(history.at(-1).fenAfter)!==key)throw Error('Replay divergence')
  const horizon=ucis.slice(i+1,i+5)
  const suffix=playLine(history.at(-1).fenAfter,horizon)
  const publicAllowed=suffix.length===horizon.length && !suffix.some(r=>excluded.has(placement(r.fenAfter)))
  roots.push({id:fingerprint(prefix),prefix:prefix.join(' '),next:horizon.join(' '),san,key,profile,kingAt,role,rookStatus,publicAllowed})
 }
 incr(tally,'sourceGames')
 if(indexed.some(i=>moves[i]==='Bxf7+'))incr(tally,'whiteGames')
 if(indexed.some(i=>moves[i]==='Bxf2+'))incr(tally,'blackGames')
 if(++scored%1000===0)console.log(scored,'scores checked')
}
const report={tally,sides,counts,profiles:Object.entries(replySets).sort((a,b)=>b[1]-a[1]),ms:Math.round(performance.now()-timed)}
console.log(JSON.stringify({tally,sides,roots:roots.length,first:report.profiles.slice(0,15)}))
writeFileSync('corpus-counts.json',JSON.stringify(report,null,2)+'\n')
writeFileSync('roots.ndjson',roots.map(r=>JSON.stringify(r)).join('\n')+'\n')
