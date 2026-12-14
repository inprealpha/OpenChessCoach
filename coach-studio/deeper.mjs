import {fromSan,asSan,moves,san,play,fenOf} from './core.mjs'
import {openEngine} from './engine.mjs'
const engine = await openEngine()
const prefix = 'Nc3 g6 d4 d6 e4 Nf6 Bf4 Bg7 e5 dxe5 dxe5 Qxd1+ Rxd1'
const lines = [
  'Nh5 Nd5 Na6 Bxa6 bxa6 Nxc7+ Kf8 Rd8#',
  'Nh5 Nd5 Na6 Nxc7+ Nxc7',
  'Nh5 Nb5 Na6 Nxc7+ Nxc7',
  'Nh5 Nd5 O-O',
  'Nh5 Nb5 O-O',
  'Nfd7 Nd5 Na6 Bxa6 bxa6 Nxc7+',
]
const visited = new Set()
const nodes = Number(process.argv[2]||500000)
try {
  for (const line of lines) {
    const seq = line.split(' ')
    for (let i=0;i<=seq.length;i++) {
      const history = seq.slice(0,i).join(' ')
      if (visited.has(history)) continue
      visited.add(history)
      const p = fromSan((prefix+' '+history).trim())
      const replies = moves(p)
      const result = {history,fen:fenOf(p),count:replies.length}
      if (replies.length<=5) result.legal = replies.map(x=>san.makeSan(p,x))
      if (replies.length) {
        const {line:pv,...scores} = await engine.score(fenOf(p),nodes,true)
        Object.assign(result,{nodes,...scores,pv:asSan(p,pv)})
      }
      console.log(JSON.stringify(result))
    }
  }
} finally { engine.close() }
