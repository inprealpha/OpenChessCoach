// All mainlines, one streaming pass. Counts are mechanical opportunities, never inferred thoughts.
import {writeFileSync} from 'node:fs'
import { Chess } from '../paper/node_modules/chessops/dist/esm/chess.js'
import { parseSan } from '../paper/node_modules/chessops/dist/esm/san.js'
import { scores } from './corpus.mjs'
const totals={}, games={}, root={}, anchored={}, byGame={}, replies={}
const add=(o,k,n=1)=>o[k]=(o[k]??0)+n
const began=Date.now()
let n=0,invalid=0
for await(const {moves} of scores()){
 const pos=Chess.default()
 const events={}, classes=new Map()
 const mark=k=>add(events,k)
 let ok=true
 for(const [i,san] of moves.entries()){
   const m=parseSan(pos,san)
   if(!m){ok=false;break}
   const moved=pos.board.get(m.from)
   const capture=san.includes('x')
   pos.play(m)
   mark('plies')
   if(capture)mark('captures')
   if(san.endsWith('#')){mark('mate');continue}
   if(capture&&moved.role!=='king'&&!pos.isInsufficientMaterial()){
     mark('nonKingCaptures')
     const from=pos.kingAttackers(m.to,pos.turn,pos.board.occupied)
     let legal=false
     const ctx=pos.ctx()
     for(const f of from){
       if(pos.dests(f,ctx).has(m.to)){legal=true;break}
     }
     mark(legal?'canTakeBack':'cannotTakeBack')
     if(!legal&&!from.isEmpty())mark('geometricButIllegal')
     if(capture&&i>0&&moves[i-1].includes('x'))mark('twoCaptures')
   }
   if(!san.endsWith('+'))continue
   mark('check')
   const ctx=pos.ctx()
   if(!ctx.checkers.has(m.to)||moved.role==='king')continue
   mark('directCheck')
   const checked=pos.turn
   let kingTakes=false,otherTakes=false,someMoveWithoutKing=false,canAvoidKingTakes=false
   for(const [f,to] of pos.allDests(ctx)){
     if(to.isEmpty())continue
     if(f===ctx.king){
       if(to.has(m.to))kingTakes=true
       if(!to.without(m.to).isEmpty())canAvoidKingTakes=true
     } else{
       if(to.has(m.to))otherTakes=true
       someMoveWithoutKing=true
       canAvoidKingTakes=true
     }
   }
   if(someMoveWithoutKing)mark('canStay')
   else mark('mustMoveKing')
   if(kingTakes){
     mark('kingCanTake')
     if(!otherTakes)mark('onlyKingCanTake')
     if(!canAvoidKingTakes)mark('kingHasToTake')
     if(!otherTakes&&canAvoidKingTakes)mark('kingOnlyButCanDecline')
     if(otherTakes)mark('kingAndOtherCanTake')
   }
   if(capture&&kingTakes)mark('kingCanOnCapture')
 }
 n++
 if(!ok){invalid++;continue}
 for(const [k,v] of Object.entries(events)){add(totals,k,v);add(games,k)}
 if(events.onlyKingCanTake&&events.kingAndOtherCanTake)add(byGame,'otherBoth')
 if(events.kingHasToTake&&events.kingOnlyButCanDecline)add(byGame,'exceptKingBoth')
 if(events.mustMoveKing&&events.canStay)add(byGame,'stayBoth')
 if(events.cannotTakeBack&&events.canTakeBack)add(byGame,'takeBoth')
 if(n%20000===0)console.log(n,'games', Math.round((Date.now()-began)/1000),'s')
}
const report={n,invalid,totals,games,byGame}
console.log(report)
writeFileSync('ordinary.json',JSON.stringify(report,null,2)+'\n')
