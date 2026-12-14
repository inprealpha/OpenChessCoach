import fs from 'node:fs'
import {fromSan,fenOf,advance,asSan,load,makeUci,moves,san,play,parseUci,compareBranches} from './core.mjs'
const games = JSON.parse(fs.readFileSync(new URL('./reserve.json',import.meta.url)))['2025-01']
// Three deliberately selected teaching examples. The first move in each
// pair happened in the source. The second move in each pair is generated.
export const probes = [
  ['173',5,'e7e6','f3f7','e7e5'],
  ['108',17,'c8b7','b5d6','c8d7'],
  ['247',62,'a2a4','b7d5','a2a3']
].map(([id,ply,observed,candidate,alternative])=>{
  const words = games[Number(id)].split(' ')
  const p = fromSan(words.slice(0,ply).join(' '))
  if (asSan(p,[observed,candidate]).join(' ')!==words.slice(ply,ply+2).join(' ')) throw Error('History mismatch '+id)
  const variants = compareBranches(p,parseUci(observed),parseUci(candidate))
  const changed = variants.alternatives.find(x=>makeUci(x.m)===alternative)
  if (!changed?.outcomes.includes('mate')) throw Error('Missing proof '+id)
  return {id,month:'2025-01',game:id,fen:fenOf(p),observed,candidate,alternative}
})
export function challenge(id,real) {
  const probe = probes.find(t=>t.id===id)
  const prior = real ? probe.observed : probe.alternative
  const p = load(probe.fen)
  const before = play(p,prior)
  const q = play(before,probe.candidate)
  return {id,real,fen:fenOf(before),after:fenOf(q),context:asSan(p,[prior,probe.candidate]),
    answers:moves(q).map(m=>san.makeSan(q,m)).sort(),mate:q.isCheckmate()}
}
