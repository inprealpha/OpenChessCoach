import { between } from 'chessops/attacks'
import { makeSquare, parseSquare } from 'chessops/util'
import type { GradedMove } from '@chess-coach/shared/analysis'
import { legalMoves, outcomeOf, positionFromFen } from '@chess-coach/shared/chess'
import { readLine, type LinePly } from '@chess-coach/shared/coach/explain'

export type Caption = { kind: string; text: string; focus: string; tier: 'contrast' | 'line' | 'board' }
const sq = (s: string) => parseSquare(s)!
const piece = (fen: string, s: string) => positionFromFen(fen).board.get(sq(s))
const role = (m: LinePly) => m.promotion ?? m.role
const check = (m?: LinePly) => !!m?.san.match(/[+#]$/)
const direct = (m: LinePly) => positionFromFen(m.fenAfter).ctx().checkers.has(sq(m.to))
const path = (m: LinePly, s: string) => between(sq(m.from), sq(m.to)).has(sq(s))
const takers = (m: LinePly, target = m.to) => legalMoves(m.fenAfter).filter(u => u.slice(2,4) === target)
const value = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 20 }

function covers(m: LinePly, target: string, from = m.to) {
  const pos = positionFromFen(m.fenAfter), board = pos.board
  const a = sq(from), b = sq(target)
  if (!pos.kingAttackers(b,m.side,board.occupied).has(a)) return false
  const king = board.kingOf(m.side)!
  // A geometric attack by a pinned piece need not be usable.
  return pos.kingAttackers(king === a ? b : king, pos.turn, board.occupied.without(a).with(b)).without(b).isEmpty()
}

const contrast = (kind: string, text: string, focus: string): Caption => ({kind,text,focus,tier:'contrast'})
const line = (kind: string, text: string, focus: string): Caption => ({kind,text,focus,tier:'line'})
const board = (kind: string, text: string, focus: string): Caption => ({kind,text,focus,tier:'board'})

function prefix(fen: string, moves: string[]) {
  const plies = readLine(fen,moves)
  for (let i=0; i<plies.length-1; i++)
    if (outcomeOf(plies[i]!.fenAfter)) return plies.slice(0,i+1)
  return plies
}

/** A local board observation for a selected mistake. No score, causal claim, or prediction. */
export function caption(move: GradedMove, next?: GradedMove, geometry = true): Caption | undefined {
  const { fenBefore: fen, uci, candidates } = move, best = candidates[0]
  if (!best || best.uci === uci || best.pv[0] !== best.uci) return
  const after = next?.fenBefore === move.fenAfter && next.ply === move.ply+1 ? next.candidates[0] : undefined
  const here = candidates.find(c => c.uci === uci && c.pv[0] === uci)
  const reply = after && after.pv[0] === after.uci ? after.pv : here?.pv.slice(1) ?? []
  const [p,r,u,v] = prefix(fen,[uci,...reply.slice(0,3)]) // played, their reply, ours, theirs
  const [b,t,w] = prefix(fen,best.pv.slice(0,3))           // better, their reply, ours
  if (!p || !b || p.fenAfter !== move.fenAfter || p.san !== move.san || b.san !== best.san) return
  if (b.san.endsWith('#')) return line('mate',`You can give checkmate on ${b.to}.`,b.to)
  if (outcomeOf(p.fenAfter) || outcomeOf(b.fenAfter)) return
  if (!t && best.score?.cp === 0) return // Could be a draw by repetition.
  // The same reply must be replayed. Its capture, check and possible answers may all change.
  const same = r && readLine(b.fenAfter,[r.uci])[0]
  if (r?.san.endsWith('#') && !same?.san.endsWith('#'))
    return contrast('mated',`After ${p.san}, they can give checkmate on ${r.to}.`,r.to)

  if (r?.captured && r.capturedAt === r.to && !r.promotion && (!p.captured || value[p.captured] < value[r.captured])) {
    const back = takers(r)
    if (!p.san.startsWith('O-O') && !b.san.startsWith('O-O') && !p.promotion && !b.promotion) {
      const start = p.to === r.to ? p.from : r.to  // track the victim, not just the square
      const end = b.from === start ? b.to : start
      if (start === r.to && end === start && same?.captured === r.captured && !back.length && !outcomeOf(same.fenAfter) && takers(same).length)
        return contrast('recover',`${b.san} lets you take back if the ${r.from} ${r.role} takes on ${r.to}.`,start)
      if ((!back.length || value[role(r)] < value[r.captured]) && !takers(b,end).length && positionFromFen(b.fenAfter).epSquare === undefined) {
        if (start === r.to && end === start && path(r,b.to) && r.role !== 'pawn')
          return contrast('block',`${b.san} blocks their ${r.role}’s path to your ${r.captured} on ${start}.`,start)
        if (b.from === start && b.to !== r.to)
          return contrast('dodge',`After ${p.san}, they can take your ${r.captured} on ${r.to}. ${b.san} avoids that.`,start)
        if (p.to === r.to || !same)
          return contrast('hit',`After ${p.san}, the ${r.role} on ${r.from} can take your ${r.captured}.`,r.from)
      }
    }
    if (!same && !back.length)
      return contrast('loose',`After ${p.san}, ${r.san} takes your ${r.captured}. You can’t take back.`,r.to)
  }
  if (r && same && r.role !== 'king' && !r.promotion && !r.captured && !same.captured &&
      !outcomeOf(same.fenAfter) && !outcomeOf(r.fenAfter) && !takers(r).length && takers(same).some(m => m.startsWith(b.to)))
    return contrast('cover',`${b.san} covers ${r.to} if their ${r.role} moves there from ${r.from}.`,r.from)
  if (r && check(r) && !check(same) && direct(r))
    return contrast('check',`After ${p.san}, watch for a ${role(r)} check from ${r.to}.`,r.to)

  // If the next move by the same piece captures its target, point to the attack now.
  if (t && w?.captured && w.from === b.to && w.capturedAt === w.to && w.to !== t.to &&
      piece(b.fenAfter,w.to)?.role === w.captured && covers(b,w.to) && !covers(p,w.to,p.from === b.from ? p.to : b.from)) {
    const verb = direct(b) ? 'gives check and attacks' : 'attacks'
    return line('aim',`From ${b.to} your ${role(b)} ${verb} the ${w.captured} on ${w.to}.`,w.to)
  }
  if (b.capturedAt && b.capturedAt !== b.to)
    return line('pass',`${b.san} takes the pawn on ${b.capturedAt} en passant.`,b.capturedAt)
  if (b.captured && !takers(b).length && !(p.to === b.to && !takers(p).length))
    return line('take',`${b.san} takes their ${b.captured}. They can’t take back right away.`,b.to)
  if (check(b) && legalMoves(b.fenAfter).length === 1 && t)
    return line('only',`${b.san} leaves them just one legal reply, ${t.san}.`,t.from)
  if (check(b) && !direct(b) && !b.san.startsWith('O-O')) {
    const origin = makeSquare(positionFromFen(b.fenAfter).ctx().checkers.first()!)
    return line('discover',`${b.san} uncovers a check from your ${piece(fen,origin)!.role} on ${origin}.`,origin)
  }
  if (r && v?.captured && v.capturedAt === v.to && v.from === r.to && v.to !== u?.to &&
      piece(r.fenAfter,v.to)?.role === v.captured && covers(r,v.to) && (!same || !covers(same,v.to)))
    return contrast('aimed',`After ${p.san}, ${r.san} attacks your ${v.captured} on ${v.to}.`,v.to)
  if (r && !same && !r.promotion && !r.san.startsWith('O-O') && !check(b)) {
    if (b.capturedAt === r.from)
      return contrast('first',`You can take the ${r.from} ${r.role} that could answer ${p.san} with ${r.san}.`,r.from)
    if (!r.captured && !b.captured && r.role !== 'king')
      return contrast('prevent',`${b.san} keeps their ${r.from} ${r.role} off ${r.to} for a move.`,r.from)
  }

  // Skip a continuation both moves allow, even if only one saved line shows it.
  const [also,again] = t ? readLine(p.fenAfter,w ? [t.uci,w.uci] : [t.uci]) : []
  if (t && w && !again && !w.promotion) {
    if (t.capturedAt === b.to && w.capturedAt === t.to && t.to === b.to && w.from !== b.from)
      return line('recap',`After ${b.san} ${t.san}, the ${w.role} on ${w.from} can take back.`,w.from)
    if (w.from !== b.to && (w.to === b.from || path(w,b.from)) && !b.san.startsWith('O-O') && p.from !== b.from) {
      if (w.san.startsWith('O-O')) return line('clear',`${b.san} clears ${b.from} for castling.`,w.from)
      return line('clear',`${b.san} clears ${b.from} for your ${w.role} on ${w.from}.`,w.from)
    }
    if ((w.captured || direct(w)) && (w.from === b.to || w.to === t.to || !readLine(fen,[w.uci])[0])) {
      const action = w.captured ? `take their ${w.captured} on ${w.capturedAt}` : `check on ${w.to}`
      return line('follow',`After ${b.san} ${t.san}, your ${w.role} can ${action}.`,w.to)
    }
    if (w.from === b.to && w.to !== b.from && w.role !== 'king')
      return line('route',`If they answer ${b.san} with ${t.san}, your ${w.role} can go on to ${w.to}.`,w.to)
  }
  if (t && b.captured && t.capturedAt === b.to && !also?.captured)
    return line('trade',`After ${b.san}, their ${t.role} on ${t.from} can take back.`,t.from)
  if (check(b)) {
    const replies = legalMoves(b.fenAfter)
    if (replies.every(m => piece(b.fenAfter,m.slice(0,2))?.role === 'king'))
      return line('king',`${b.san} forces their king to move.`,b.to)
    return line('count',`They have ${replies.length} legal replies to ${b.san}.`,b.to)
  }
  if (!geometry) return
  if (b.san.startsWith('O-O')) {
    const rank = b.to[1]!, short = b.to[0] === 'g', from = (short ? 'h' : 'a')+rank
    return board('castle',`Castling brings your rook from ${from} to ${short ? 'f' : 'd'}${rank}.`,from)
  }
  // Restrict static geometry to a square touched in a saved line.
  for (const s of [t?.from,r?.from,w?.to,v?.to,t?.to]) {
    if (!s || !covers(b,s) || covers(p,s,p.from === b.from ? p.to : b.from)) continue
    const occupant = piece(b.fenAfter,s)
    if (occupant?.color === b.side || occupant && t?.from !== s && r?.from !== s) continue
    const detail = occupant ? `, where their ${occupant.role} stands` : ''
    return board('square',`From ${b.to}, your ${role(b)} covers ${s}${detail}.`,s)
  }
}
