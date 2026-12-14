import {asSan,Chess,compareBranches,convergences,fenOf,fromSan,load,makeUci,mateClaim,moves,parseUci,play,push,san,advance} from './core.mjs'
export const gamePrefix = 'Nc3 g6 d4 d6 e4 Nf6 Bf4 Bg7 e5 dxe5 dxe5 Qxd1+ Rxd1'
export const game = suffix=>fromSan((gamePrefix+' '+suffix).trim())
export const main = 'Nh5 Nd5 Na6 Bxa6 bxa6 Nxc7+ Kf8 Rd8#'
export const reach = 'Nc3 h5 Ne4 h4 Nf6+ exf6 d4 d6 Bh6 gxh6 Nf3 Na6 Ng5 fxg5 e3 f5 Bd3 Kf7 O-O Kg6 Qd2 Kh5 b4 Kg4 c4 h5 b5 Nb4 a4 Nc2 b6 axb6 a5 bxa5 Rxa5 Rxa5 Qxa5 Ne1 c5 dxc5 dxc5 Bxc5 Qxc5 Qd6 Qxc7 Qxh2+ Kxh2 Nc2 Re1 Nxe1 Kg1 Nf6 Qxc8 Ne8 Qxb7 Nd6 Qc6 Rh7 Qb6 Rh8 Qc6 Ra8 Qc7 Ra5 Qc6 Ra4 Qxd6'
export const composition = '8/8/3Q4/5ppp/r5kp/3BP3/5PP1/4n1K1 b - - 0 34'
export function proofInTwo(p) {
  const proofs = []
  for (const m of moves(p)) {
    const q = push(p,m)
    if (q.isCheckmate()) {proofs.push({move:makeUci(m),replies:[]}); continue}
    const replies = moves(q)
    if (!replies.length) continue
    const lines = []
    if (replies.every(n=>{
      const r = push(q,n)
      const finish = moves(r).filter(z=>push(r,z).isCheckmate()).map(makeUci)
      if (finish.length) lines.push({reply:makeUci(n),finish})
      return !!finish.length
    })) proofs.push({move:makeUci(m),replies:lines})
  }
  return proofs
}
export function rescueForecast(position,observed,candidate,anticipated) {
  const prior = parseUci(observed)
  const result = compareBranches(position, prior, parseUci(candidate),false)
  const found = []
  for (const item of result.alternatives) {
    if (!item.outcomes.includes('line')) continue
    const common = convergences(result.seen,item.variant,prior,item.m).find(x=>x.a===anticipated)
    if (common) found.push({prior:makeUci(item.m),common,
      moves:[result.seen,item.variant].map(x=>x.captures.map(makeUci))})
  }
  return found
}
export function shiftedReply(position,observed,candidate,continuation,target) {
  const result = compareBranches(position,parseUci(observed),parseUci(candidate),false)
  const found = []
  for (const item of result.alternatives) {
    let q = item.variant.q
    let holds = true
    for (const word of continuation) {
      if (!q.isLegal(parseUci(word))) {holds=false; break}
      q=play(q,word)
    }
    if (holds && q.isLegal(parseUci(target)))
      found.push({prior:makeUci(item.m),replies:moves(q).map(makeUci)})
  }
  return found
}
export const forkPair = ()=>rescueForecast(game('Nh5'),'c3d5','b8a6','d5c7')
export const escapePair = ()=>shiftedReply(game(''),'f6h5','c3d5',['b8a6','f1a6','b7a6','d5c7'],'e8d8')
export function puzzlePair() {
  const p = load(composition)
  const result = compareBranches(p,parseUci('a4a1'),parseUci('d3e2'),false)
  const claim = mateClaim(result,'e1f3','e2f3')
  const matched = claim.matched.map(a=>makeUci(a.m))
  return {legal:moves(p).length,matched,winning:proofInTwo(result.active)}
}
