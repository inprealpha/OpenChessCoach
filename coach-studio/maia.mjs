// Optional offline plausibility check with the 5M Maia-3 ONNX release.
// Reconstruct both branches with full legal move history. Do not store names or ratings.
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {join,dirname} from 'node:path'
import {pathToFileURL} from 'node:url'
import {Chess,dep,moves,makeUci,parseUci,san,play,load,fenOf,squareFile} from './core.mjs'
const read = name=>JSON.parse(fs.readFileSync(new URL(name,import.meta.url)))
const require = createRequire(import.meta.url)
const dir = dep ? join(dep,'onnxruntime-web/dist') : dirname(require.resolve('onnxruntime-web/ort-wasm-simd-threaded.wasm'))
const ort = require(join(dir,'ort.node.min.js'))
ort.env.wasm.numThreads = 1
ort.env.wasm.wasmBinary = fs.readFileSync(join(dir,'ort-wasm-simd-threaded.wasm'))
ort.env.wasm.wasmPaths = {mjs:pathToFileURL(join(dir,'ort-wasm-simd-threaded.mjs')).href}
const model = fs.readFileSync(process.argv[2])
if (createHash('sha256').update(model).digest('hex')!=='10ab0eeee51592dcf1593ccac0a8bd2d64d516e0191d384370ee74d129b472e9')
  throw Error('Unknown Maia-3 model')
const net = await ort.InferenceSession.create(model)
const elo = value=>new ort.Tensor('int64',BigInt64Array.of(BigInt(value)),[1])
const roles = ['pawn','knight','bishop','rook','queen','king']
const rank = (p,m)=> {
  // chessops represents castling as king to rook. This model uses king to c or g.
  if (p.board.getColor(m.to)===p.turn) {
    m = {from:m.from,to:m.from+(m.from<m.to ? 2 : -2)}
  }
  const flip = p.turn==='white'?0:56
  const uci = makeUci(m)
  const index = m.promotion ?
    4096+32*squareFile(m.from)+4*squareFile(m.to)+'qrbn'.indexOf(uci[4]) :
    64*(m.from^flip)+(m.to^flip)
  return {uci,index}
}
async function policy(states,own=1500,other=1500) {
  const input = new Float32Array(64*97)
  for (let t=0;t<8;t++) {
    const pos = states[Math.max(0,states.length-8+t)]
    const flip = pos.turn==='white'?0:56
    for (const [square,piece] of pos.board) {
      const plane = roles.indexOf(piece.role)+(piece.color===pos.turn?0:6)
      input[(square^flip)*97+t*12+plane] = 1
    }
  }
  const scores = await net.run({
    tokens:new ort.Tensor('float32',input,[1,64,97]), self_elos:elo(own), oppo_elos:elo(other)
  })
  const p = states.at(-1)
  const legal = moves(p).map(m=>rank(p,m)).map(({uci,index})=>({uci,score:scores.logits_move.data[index]}))
  legal.sort((a,b)=>b.score-a.score)
  const weights = legal.map(a=>Math.exp(a.score-legal[0].score))
  const sum = weights.reduce((a,b)=>a+b,0)
  return Object.fromEntries(legal.map(({uci},i)=>[uci,{rank:i+1,p:weights[i]/sum}]))
}
const history = (sequence,notation) => {
  const h = [Chess.default()]
  for (const word of sequence) {
    const m = notation==='san' ? san.parseSan(h.at(-1),word) : parseUci(word)
    h.push(play(h.at(-1),m))
  }
  return h
}
const result = []
try {
  if (process.argv[3] && !process.argv[3].startsWith('--')) {
    const examples = JSON.parse(fs.readFileSync(process.argv[3])).positions
    let correct = 0
    for (const item of examples) {
      const states = history(item.moves.trim().split(/\s+/).filter(Boolean),'uci')
      const top = Object.keys(await policy(states,item.rating,item.opponentRating)).slice(0,3).join(' ')
      correct+=Number(top===item.top3)
    }
    console.error('Maia-3 ordered top three parity',correct,'/',examples.length)
  }
  if (process.argv[3]==='--fresh') {
    const {probes} = await import('./fresh.mjs')
    const records = read('reserve.json')['2025-01']
    for (const item of probes) {
      const parent=load(item.fen)
      const ply=2*(parent.fullmoves-1)+Number(parent.turn==='black')
      const h=history(records[item.id].split(' ').slice(0,ply),'san')
      const prior=await policy(h)
      const branches=[]
      for (const move of [item.observed,item.alternative]) {
        const q=play(parent,move)
        const after=await policy([...h,q])
        branches.push({prior:prior[move],candidate:after[item.candidate]})
      }
      result.push({id:item.id,branches})
    }
    console.log(JSON.stringify(result))
  } else {
  const reserve = process.argv[3]==='--reserve'
  const records = read(reserve?'reserve.json':'corpus.json')
  const lines = read(reserve?'transfer.json':'lines.json')
  const audit = read(reserve?'transfer-audit.json':'audit.json')
  const t0 = performance.now()
  for (const item of lines) {
    const {id,fen,observed,candidate,alternative} = item
    const parent = load(fen)
    const ply = 2*(parent.fullmoves-1)+Number(parent.turn==='black')
    const states = history(records[item.month||'2025-01'][Number(item.game||id)].split(' ').slice(0,ply),'san')
    if(fenOf(states.at(-1))!==fen) throw Error('Bad reconstructed history '+id)
    const prior = await policy(states)
    const row = audit.find(x=>x.id===id && x.budget===4096)
    const out = {id,observed:prior[observed],alternative:prior[alternative]}
    for (const kind of ['covered','exposed']) {
      const pos = play(parent,row[kind].prior)
      const own = await policy([...states,pos])
      out[kind] = own[candidate]
      if (kind==='exposed') {
        const replies = await policy([...states,pos,play(pos,candidate)])
        out.capture = row.exposed.capturedBy.map(x=>replies[x])
      }
    }
    result.push(out)
  }
  console.error('400-scale batch ms',Math.round(performance.now()-t0),'calls',lines.length*4)
  console.log(JSON.stringify(result))
  }
} finally {await net.release()}
