// Deterministic comparison policies. No access to the answer card.
import {chess,lines,load} from './project.mjs'
const {legalMoves,piecesOf,playUci,isCheck,turnOf}=chess
const {readLine}=lines
const {nullMoveFen}=await load('threat')
const value = {pawn:1, knight:3, bishop:3, rook:5, queen:9, king:0}
export const gain = m => (value[m?.captured] ?? 0) + (m?.promotion ? value[m.promotion]-1 : 0)
const man = (fen,square) => piecesOf(fen).find(p=>p.square===square)
export function takes(fen,square){
  const p=man(fen,square)
  if(!p || p.color===turnOf(fen)) return []
  return legalMoves(fen).filter(u=>p.role==='pawn' || u.slice(2,4)===square)
    .map(u=>readLine(fen,[u])[0]).filter(m=>m?.capturedAt===square)
}
function recaps(m){ return takes(m.fenAfter,m.to).sort((a,b)=>gain(b)-gain(a) || value[a.role]-value[b.role] || a.uci.localeCompare(b.uci)) }
export function immediate(m,plan){
  return gain(m)-gain(plan)-gain(recaps(m)[0])
}
// Diagnostic, fixed before examining this policy's success rates.
// The blind solver receives the board alone. It never receives the plan.
// The aware solver has the same board and shortlist but plays the plan first.
function witness(fen,x) {
  if(!fen) return
  const targets = new Set(piecesOf(fen).filter(p=>!['king','pawn'].includes(p.role)).map(p=>p.square))
  const wins=[]
  for(const move of legalMoves(fen)){
    const m=playUci(fen,move)
    if(m.san.endsWith('#')) return {r:move,gain:100}
    if(!targets.has(move.slice(2,4)) || !m.san.includes('x')) continue
    const score=immediate(readLine(fen,[move])[0],x)
    if(score>=2)wins.push({r:move,gain:score})
  }
  return wins.sort((a,b)=>b.gain-a.gain)[0]
}
export function propose(fen, shortList, plan) {
  const candidates=[]
  for(const [rank,line] of shortList.entries()){
    const [q,y]=line.pv
    if(!q||!y) continue
    const after = playUci(fen,q)?.fenAfter
    if(!after || isCheck(after)) continue
    const x=plan ? readLine(after,[plan])[0] : undefined
    const board=plan?x?.fenAfter:nullMoveFen(after)
    const threat=witness(board,x)
    if(threat) candidates.push({q,r:threat.r,y,rank:rank+1})
  }
  return candidates
}
export function branch(fen, q, plan) {
  const after=playUci(fen,q).fenAfter
  const x=plan?readLine(after,[plan])[0]:undefined
  const w=witness(plan?x?.fenAfter:nullMoveFen(after),x)
  return w?.r??null
}

// The following version receives only the initial diagram.
const cost={pawn:1,knight:3,bishop:3,rook:5,queen:9,king:10}
const center=to=>Math.abs(to.charCodeAt(0)-100.5)+Math.abs(+to[1]-4.5)
function attacks(fen){
 const occupied=new Set(piecesOf(fen).map(m=>m.square))
 return legalMoves(fen).filter(u=>occupied.has(u.slice(2,4)) || u.length>4)
  .map(u=>readLine(fen,[u])[0]).filter(m=>m.captured||m.promotion)
  .map(m=>({m,s:immediate(m)}))
}
function exposure(m) {
  return Math.max(0,...attacks(m.fenAfter).map(t=>t.s-gain(m)))
}
function compare(a,b){
 for(let i=0;i<a.order.length;i++) if(a.order[i]!==b.order[i]) return b.order[i]-a.order[i]
 return a.move.uci.localeCompare(b.move.uci)
}
export function rulesOnly(fen){
 const threats=[]
 for(const u of legalMoves(fen)){
  const move=readLine(fen,[u])[0]
  if(/[+#]$/.test(move.san)) continue
  const shadow=nullMoveFen(move.fenAfter)
  if(!shadow) continue
  for(const {m,s} of attacks(shadow)){
    if(m.from!==move.to || !m.captured || m.captured==='pawn'||s<2)continue
    threats.push({move,hit:m,order:[-exposure(move),gain(move),-cost[move.role],s,-center(move.to)]})
  }
 }
 const top=threats.sort(compare)[0]
 if(!top)return
 const {move:q,hit:r}=top, repairs=[]
 for(const u of legalMoves(q.fenAfter)){
  const move=readLine(q.fenAfter,[u])[0]
  const risk=exposure(move)
  repairs.push({move,order:[-risk,immediate(move),+(move.from===r.capturedAt),-center(move.to)]})
 }
 const y=repairs.sort(compare)[0]?.move
 if(y)return {q:q.uci,r:r.uci,y:y.uci}
}
