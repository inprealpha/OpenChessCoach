import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {dep} from './core.mjs'
const stockfish = dep ? join(dep,'stockfish/bin/stockfish-18-lite-single.js') :
  createRequire(import.meta.url).resolve('stockfish/bin/stockfish-18-lite-single.js')
export async function openEngine() {
  const native = process.env.NATIVE_FISH
  const engine = spawn(native || process.execPath,native ? [] : [stockfish],{stdio:['pipe','pipe','inherit']})
  const output = createInterface({input:engine.stdout})[Symbol.asyncIterator]()
  const write = msg=>engine.stdin.write(msg+'\n')
  async function wait(re) {
    const lines = []
    for (;;) {
      const {done,value} = await output.next()
      if (done) throw Error('Engine terminated unexpectedly')
      lines.push(value)
      if (re.test(value)) return lines
    }
  }
  write('uci')
  await wait(/^uciok/)
  write('setoption name Hash value 8')
  write('setoption name Threads value 1')
  write('isready')
  await wait(/^readyok/)
  return {
    close() { write('quit'); engine.stdin.end() },
    async inspect(position) {
      write('position '+position)
      write('d')
      const fields = await wait(/^Checkers:/)
      write('go perft 1')
      const results = await wait(/^Nodes searched:/)
      const legal = results.filter(s=>/^[a-h][1-8][a-h][1-8][qrbn]?: 1$/.test(s)).map(s=>s.split(':')[0]).sort()
      if (legal.length!==Number(results.at(-1).split(':')[1])) throw Error('Bad perft count')
      return {
        fen:fields.find(s=>s.startsWith('Fen:')).slice(4).trim(),
        checking:fields.at(-1).slice(9).trim().split(/\s+/).filter(Boolean).sort(),
        legal
      }
    },
    async score(fen, nodes, showLine=false) {
      write('ucinewgame')
      write('isready')
      await wait(/^readyok/)
      write('position fen '+fen)
      write('go nodes '+nodes)
      const lines = await wait(/^bestmove/)
      const raw = lines.findLast(x=>/score (cp|mate) -?\d+/.test(x) && !/upperbound|lowerbound/.test(x))
      if(!raw) throw Error('Missing score '+fen)
      const [,unit,value] = /score (cp|mate) (-?\d+)/.exec(raw)
      const best = lines.at(-1).split(' ')[1]
      const pv = raw.split(' pv ')[1]?.split(' ')[0]
      const details = showLine ? {line:raw.split(' pv ')[1]?.split(' ').slice(0,10), depth:Number(/depth (\d+)/.exec(raw)[1])} : {}
      return {best,unit,value:+value,exactPV:pv===best,...details}
    }
  }
}
