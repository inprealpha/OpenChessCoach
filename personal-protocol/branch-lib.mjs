import { readFileSync } from 'node:fs'
import { Chess } from '../paper/node_modules/chessops/dist/esm/chess.js'
import { parseSan, makeSanAndPlay } from '../paper/node_modules/chessops/dist/esm/san.js'
import { makeFen } from '../paper/node_modules/chessops/dist/esm/fen.js'
import { makeSquare, makeUci, parseSquare, parseUci } from '../paper/node_modules/chessops/dist/esm/util.js'
import { legalMoves, playUci, positionKey, turnOf, playLine, INITIAL_FEN, positionFromFen } from '../paper/packages/shared/src/chess.ts'
export const allRoots = JSON_FILE => readFileSync(JSON_FILE??'roots.ndjson','utf8').trim().split('\n').map(x=>JSON.parse(x))
export const bankRoots=({san,role,publicAllowed,kingAt,prefix,next})=> {
 const sq=san[2]+san[3]
 const adjacent = Math.max(Math.abs(sq.charCodeAt(0)-kingAt.charCodeAt(0)),Math.abs(Number(sq[1])-Number(kingAt[1])))===1
 return role==='pawn' && publicAllowed && adjacent && prefix.split(' ').length>=5 && !!next
}
export const kinds=['take','king','other','decline','stay','exceptKing']
export const flag=(pos,mv)=>{
 if(pos.board.get(mv.to)?.role!=='pawn'||!pos.isLegal(mv))return
 pos.play(mv)
 if(!pos.isCheck())return
 const king=pos.board.kingOf(pos.turn)
 if(king===undefined || Math.max(Math.abs((king>>3)-(mv.to>>3)),Math.abs(king%8-mv.to%8))!==1)return
 let total=0,kingN=0,captures=0,byKing=0,rook
 const replies=new Set()
 for(const [from,dests] of pos.allDests()){
   if(dests.isEmpty())continue
   for(const to of dests) {
     if(pos.board.get(from).role==='pawn'&&(to<8||to>=56))return
     total++
     if(from===king)kingN++
     if(to===mv.to){
       captures++
       if(from===king)byKing++
       if(pos.board.get(from).role==='rook')rook={from,to}
     }
     replies.add(makeSquare(from)+makeSquare(to))
   }
 }
 if(!total)return
 const value={take:captures>0,king:byKing>0,other:captures>byKing,decline:total>captures,stay:total>kingN,exceptKing:total>byKing}
 const applicable = {take:true,king:true,other:byKing>0,decline:captures>0,stay:true,exceptKing:byKing>0}
 if(rook) {
    const after=pos.clone()
    after.play(rook)
    const takes=[...after.allDests()].filter(([f,t])=>t.has(rook.to)).length
    value.afterRook=takes>0
    applicable.afterRook=true
 }
 return {king,value,applicable,replies,rook,checker:pos.ctx().checkers.has(mv.to)}
}
export const defaultAll=[...kinds,'afterRook']
export function turns(row) {
 const arr=row.prefix.split(' ')
 const cut=arr.length-2
 const prev=arr[cut], first=arr[cut+1]
 const fen=playLine(INITIAL_FEN,arr.slice(0,cut)).at(-1)?.fenAfter??INITIAL_FEN
 const base=positionFromFen(fen)
 const mv=parseUci(first)
 const actual=playUci(fen,prev)
 const original=flag(positionFromFen(actual.fenAfter),mv)
 if(!original)throw Error('Invalid original '+row.id)
 return {fen,prev,first,base,mv,original,actual}
}
export const oneChange=(a,b)=> {
 if(Math.abs(a.size-b.size)!==1)return false
 const [small,large]=a.size<b.size?[a,b]:[b,a]
 for(const u of small)if(!large.has(u))return false
 return true
}
export const branch=(obj,uci)=>{
 const {fen,base,mv,prev,original,actual}=obj
 if(uci===prev)return
 const before=base.clone()
 const alt=parseUci(uci)
 let quiet=!(actual.san.includes('x')||actual.san.includes('=')||actual.san.startsWith('O'))
 // Ordinary game logs use king-destination castling notation.
 if(before.board.get(alt.from)?.role==='king'&&Math.abs(alt.to-alt.from)===2){
   const after=playUci(fen,uci)
   if(!after)return
   before.play(parseSan(before,after.san))
   quiet=false
 } else {
   if(!before.isLegal(alt))return
   if(before.board.get(alt.to)||alt.promotion||before.board.get(alt.from)?.role==='pawn'&&alt.to===before.epSquare)quiet=false
   before.play(alt)
 }
 const next=flag(before,mv)
 if(!next)return
 const exact=next.king===original.king && next.checker===original.checker && oneChange(next.replies,original.replies)
 return {uci,next,exact,strict:quiet&&exact,quiet}
}
export function matching(obj,opts,d) {
 const {original:a}=obj
 return opts.filter(({next:b})=>b.applicable[d] && a.value[d]!==b.value[d] &&
  (d!=='afterRook'||(a.rook&&b.rook&&a.rook.from===b.rook.from)))
}
