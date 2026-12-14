import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
if (!process.env.OCC_REPO) throw Error('Set OCC_REPO to a compatible local application checkout')
const shared = file => pathToFileURL(resolve(process.env.OCC_REPO, 'packages/shared/src', file)).href
// Offline prototype. Call only with the linked, finished, deduplicated games returned by openingHistory.
// Does not infer recency, loss, intent, relative evaluation, or a better move.
const { INITIAL_FEN, playLine, playUci, positionKey, piecesOf, legalMoves, turnOf } = await import(shared('chess.ts'))

function captures(fen) {
  const pieces = new Map(piecesOf(fen).map(p => [p.square, p]))
  const ordinary = []
  for (const move of legalMoves(fen)) {
    if (move.length !== 4) continue
    const target = pieces.get(move.slice(2))
    if (!target || target.color === turnOf(fen)) continue
    ordinary.push({ move, target, attacker: pieces.get(move.slice(0, 2)) })
  }
  return { pieces, ordinary }
}
function unusual(san) {
  return /[x+#=]|O-O/.test(san)
}
function between(from, to, x) {
  const at = s => [s.charCodeAt(0), Number(s[1])]
  const [a, b] = at(from), [c, d] = at(to), [e, f] = at(x)
  return (c-a)*(f-b) === (e-a)*(d-b) && (e-a)*(e-c) + (f-b)*(f-d) < 0
}
// The target must exist in both, and no legal capture of it is available in the other game.
export function contrast(a, b, requireSeen=true) {
  const A = a.position ?? captures(a.habit.fenAfter)
  const B = b.position ?? captures(b.habit.fenAfter)
  const difference = B.ordinary.filter(({ target }) =>
    A.pieces.get(target.square)?.role === target.role &&
    A.pieces.get(target.square)?.color === target.color &&
    !A.ordinary.some(t => t.target.square === target.square))
  if (difference.length !== 1) return
  const [{ move, target, attacker }] = difference
  const seen = b.seen.has(move)
  if (!seen && requireSeen) return
  const direct = attacker.square === b.reply.uci.slice(2)
  const blocking = b.reply.uci.slice(0,2)
  const opens = !direct && between(attacker.square,target.square,blocking) &&
    A.pieces.get(blocking)?.color === attacker.color &&
    A.pieces.get(attacker.square)?.role === attacker.role &&
    A.pieces.get(attacker.square)?.color === attacker.color
  if (!direct && !opens) return
  const answer = playUci(b.habit.fenAfter,move)
  const retakes = captures(answer.fenAfter).ordinary.filter(c => c.target.square === target.square)
  const value = { pawn:1, knight:3, bishop:3, rook:5, queen:9, king:99 }
  const material = !retakes.length || value[target.role] > value[attacker.role]
  const piece = target.role !== 'pawn'
  const ranks = [+seen, +material, +piece, +direct, Math.min(3,a.games.size), Math.min(3,b.games.size), b.index]
  const order = a.reply.san < b.reply.san ? [a,b] : [b,a]
  const only = order.indexOf(b)
  const boards = order.map(v => ({ before:v.habit.fenBefore, after:v.habit.fenAfter, reply:v.reply.san }))
  const question = 'You played '+a.habit.san+' both times. On which board could they take your '+target.role+' on '+target.square+' immediately? Show the capture.'
  const how = direct ? 'The '+attacker.role+' on '+attacker.square+' can take '+target.square+'.' :
    'Moving off '+blocking+' opens the line from '+attacker.square+' to '+target.square+'.'
  const verified = seen ? 'They played '+answer.san+' in this game.' : answer.san+' is legal here.'
  const reply = !retakes.length ? 'You had no immediate recapture on '+target.square+'.' :
    'One legal recapture is '+playUci(answer.fenAfter,retakes[0].move).san+'.'
  const explanation = [verified,how,'After '+a.reply.san+' and '+a.habit.san+', no capture on '+target.square+' was legal.',reply].join(' ')
  return { ranks, boards, only, question, answer, explanation, seen, material, piece, direct }
}

function outranks(a,b) {
  if (!b) return true
  for (const i of a.ranks.keys()) if (a.ranks[i]!==b.ranks[i]) return a.ranks[i]>b.ranks[i]
  return false
}
export function questions(games, requireSeen=true) {
  const grouped = new Map(), used = new Set()
  for (const game of games.slice(0,150)) {
    if (used.has(game.id)) continue
    const moves = game.moves.slice(0,10)
    const line = playLine(INITIAL_FEN,moves)
    if (!line.length || moves.length !== line.length) continue
    used.add(game.id)
    const visited = new Set()
    for (let i=line.length-1;i>=2;i--) {
      const habit = line[i], reply = line[i-1]
      if (turnOf(habit.fenBefore) !== game.playerSide) continue
      const here = positionKey(habit.fenBefore)
      if (visited.has(here)) continue
      visited.add(here)
      if (unusual(habit.san) || unusual(reply.san)) continue
      const key = positionKey(reply.fenBefore)+' '+habit.uci+' '+habit.san
      const pair = grouped.get(key) ?? new Map()
      const v = pair.get(reply.uci) ?? { habit, reply, index:i, seen:new Set(), games:new Set() }
      v.games.add(game.id)
      if (line[i+1]) v.seen.add(line[i+1].uci)
      pair.set(reply.uci,v)
      grouped.set(key,pair)
    }
  }
  let pick
  for (const branches of grouped.values()) {
    if (branches.size<2) continue
    const candidates = [...branches.values()]
    for (const v of candidates) v.position = captures(v.habit.fenAfter)
    for (const b of candidates) for (const a of candidates) {
      if (a===b || [...a.games].some(id => b.games.has(id))) continue
      const candidate = contrast(a,b,requireSeen)
      if (candidate && outranks(candidate,pick)) pick=candidate
    }
  }
  return pick
}
