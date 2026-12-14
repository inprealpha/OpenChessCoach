// Reference only. Call after both submissions passed for the SAME exercise,
// first move, reply, repair and engine session. Never use a stored answer in
// place of the player's moves. No guess about intent, duration or best play.
import {chess,lines,search,grader} from './project.mjs'
const {legalMoves,playUci,piecesOf,isCheck}=chess
const {readLine}=lines
const {advance,replay}=search
const worth={pawn:1,knight:3,bishop:3,rook:5,queen:9,king:0}
const profit=m=>(worth[m?.captured]??0)+(m?.promotion?worth[m.promotion]-1:0)
const man=(fen,at)=>piecesOf(fen).find(p=>p.square===at)
const captures=(fen,at)=>legalMoves(fen).filter(u=>u.slice(2,4)===at)
  .flatMap(u=>readLine(fen,[u])).filter(m=>m.capturedAt===at)
function rook(m){
  if(!m.san.startsWith('O-O'))return
  const rank=m.from[1],long=m.to[0]==='c'
  return {from:(long?'a':'h')+rank,to:(long?'d':'f')+rank}
}
function from(m,at){return m.to===at?m.from:rook(m)?.to===at?rook(m).from:at}
function to(m,at){return m.from===at?m.to:rook(m)?.from===at?rook(m).to:at}
function onRay(hit,square){
  if(!['queen','bishop','rook'].includes(hit.role))return false
  const file=hit.from.charCodeAt(0),rank=+hit.from[1]
  const dx=hit.to.charCodeAt(0)-file,dy=+hit.to[1]-rank
  for(let i=1;i<Math.max(Math.abs(dx),Math.abs(dy));i++){
    const p=String.fromCharCode(file+i*Math.sign(dx))+(rank+i*Math.sign(dy))
    if(p===square)return true
  }
  return false
}
const quiet=reason=>({kind:'withhold',reason})
const show=(kind,text,mark,sequence=[])=>({kind,text,mark,sequence})
export async function contrast(c,q,r,y,session,signal){
  search.cancelled(signal)
  const root=replay(c.startFen,c.moves)
  if(!root||root.fen!==c.fen||root.end||c.side===chess.turnOf(root.fen))return quiet('history')
  const setup=advance(root,q)
  if(!setup||setup.end)return quiet('first')
  const plan=advance(setup,c.plan),fix=advance(setup,y)
  if(!plan||!fix||plan.end||fix.end)return quiet('ended or illegal')
  const result=advance(plan,r)
  if(!result)return quiet('reply')
  const [,x,hit]=readLine(root.fen,[q,c.plan,r])
  const [alt]=readLine(setup.fen,[y])
  if(result.end?.reason==='checkmate'){
    if(legalMoves(fix.fen).some(u=>playUci(fix.fen,u).san.endsWith('#')))return quiet('mate still possible')
    return show('mate',alt.san+' leaves no mate in one.',[alt.to])
  }
  if(result.end||!hit.captured||hit.captured==='pawn'||hit.promotion||x.promotion||alt.promotion)
    return quiet('no supported piece capture')
  // The reply took a non-pawn. The recapture, if any, takes the attacker
  // on the same square. A pawn capturing the victim cannot be taken en passant.
  const back=Math.max(0,...captures(result.fen,hit.to).map(profit))
  if(profit(hit)-profit(x)-back<2)return quiet('no clear immediate loss')
  const lost=hit.capturedAt,origin=from(x,lost),at=to(alt,origin)
  const role=hit.captured
  for(const [fen,sq] of [[setup.fen,origin],[fix.fen,at]]){
    const p=man(fen,sq)
    if(p?.role!==role||p.color!==c.side)return quiet('identity')
  }
  const tries=captures(fix.fen,at)
  const base=[lost,at]
  if(!tries.length){
    if(isCheck(fix.fen))
      return show('check',alt.san+' gives check. Your '+role+' on '+at+' cannot be taken this turn.',base)
    if(alt.capturedAt===hit.from)
      return show('attacker',alt.san+' takes the '+hit.role+' that captured your '+role+' in the first line.',[hit.from,at])
    if(at===lost&&onRay(hit,x.from)){
      const blocker=man(fix.fen,x.from)
      if(blocker?.color===c.side&&blocker.role===x.role&&to(alt,x.from)===x.from)
        return show('block',alt.san+' leaves your '+x.role+' on '+x.from+', blocking the '+hit.role+' on '+hit.from+' from reaching '+at+'.',[hit.from,x.from,at])
    }
    const where=at===origin?'leaves':'puts'
    return show('out',alt.san+' '+where+' your '+role+' on '+at+'. It cannot be taken on the next move.',base)
  }
  if(tries.length!==1)return quiet('several captures')
  const t=tries[0],after=advance(fix,t.uci)
  if(!after||after.end||t.promotion)return quiet('capture ends the game or promotes')
  // Check the board before recommending any exchange. A cheaper recapture
  // can miss an immediate mate, as in case 220.
  const mate=legalMoves(after.fen).find(u=>playUci(after.fen,u).san.endsWith('#'))
  if(mate){
    const a=advance(after,mate)
    if(a?.end?.reason==='checkmate')
      return show('mate-response','After '+alt.san+', if they play '+t.san+', '+a.moves.at(-1).san+' is checkmate.',[at,mate.slice(2,4)],[t.uci,mate])
  }
  if(alt.captured&&profit(alt)>=profit(t)){
    return show('trade',alt.san+' takes a '+alt.captured+' first. If they play '+t.san+', they take your '+role+' in return.',[alt.capturedAt,at],[t.uci])
  }
  // A legal recapture can be a blunder. If no engine is available, stop here.
  // We show only one conditional continuation, never claim the try is optimal.
  if(!session)return quiet('needs a continuation')
  const read=session.search(signal)
  const best=await read(after,150000)
  if(!best)return quiet('no continuation')
  const reply=advance(after,best.uci)
  if(!reply||reply.end)return quiet('terminal or illegal response')
  const [a]=readLine(after.fen,[best.uci])
  const recaptures=a.capturedAt===t.to&&profit(a)>=profit(t)
  const promotes=a.promotion==='queen'&&a.captured&&profit(a)>=profit(t)
  if(!recaptures&&!promotes)return quiet('different idea')
  const forced=await read(after,150000,best.uci)
  if(!forced||best.cp-forced.cp>90)return quiet('unconfirmed')
  const grade=grader.gradeMove({best:best.score,played:forced.score,isTopMove:false,givesMate:false}).grade
  if(grade!=='Best'&&grade!=='Good')return quiet('not confirmed good')
  const start='After '+alt.san+', if they play '+t.san+', '
  const text=promotes?'you can play '+a.san+', taking the '+a.captured+' and promoting.':
    'you can take the '+t.role+' with '+a.san+'.'
  return show(promotes?'promotion':'recapture',start+text,[at,a.to],[t.uci,a.uci])
}
