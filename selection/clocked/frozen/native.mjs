// One native UCI child per worker. One line, 180,000 nodes, cleared hash.
// The UCI search sees only a position. The caller handles terminal states.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import assert from 'node:assert/strict'

export async function judge(file) {
  const child = spawn(file, [], { stdio: ['pipe', 'pipe', 'inherit'] })
  const lines = createInterface({ input: child.stdout })
  let pending, errored
  function fail(error) {
    errored = error
    if (pending) {
      clearTimeout(pending.timer)
      pending.reject(error)
      pending = undefined
    }
  }
  child.on('error', fail)
  child.stdin.on('error', fail)
  child.on('exit', () => fail(new Error('Native evaluator closed')))
  lines.on('line', (line) => {
    if (!pending) return
    const { onLine, word, timer, resolve } = pending
    onLine?.(line)
    if (line === word || line.startsWith(word + ' ')) {
      pending = undefined
      clearTimeout(timer)
      resolve(line)
    }
  })
  const command = (request, word, onLine) =>
    new Promise((resolve, reject) => {
      if (errored) return reject(errored)
      assert.equal(pending, undefined)
      pending = {
        word,
        onLine,
        resolve,
        reject,
        timer: setTimeout(() => fail(new Error('Native evaluation timed out')), 240000),
      }
      child.stdin.write(request + '\n')
    })
  const ready = (body) => command(body + '\nisready', 'readyok')
  const stop = () => {
    try {
      child.stdin.end('quit\n')
    } catch {}
  }
  process.once('exit', () => {
    if (child.exitCode === null) child.kill()
  })
  let name
  await command('uci', 'uciok', (line) => {
    if (line.startsWith('id name ')) name = line.slice(8)
  })
  assert.equal(name, 'Stockfish 17.1')
  await ready('setoption name Threads value 1\nsetoption name Hash value 16\nucinewgame')
  async function search(fen) {
    assert.ok(!fen.includes('\n'))
    await ready('setoption name Clear Hash')
    let score
    const reply = await command('position fen ' + fen + '\ngo nodes 180000', 'bestmove', (line) => {
      if (!line.startsWith('info depth ')) return
      const v = / score (cp|mate) (-?\d+)\b/.exec(line)
      if (v) score = { [v[1]]: Number(v[2]) }
    })
    const best = reply.split(' ')[1]
    assert.match(best, /^[a-h][1-8][a-h][1-8][nbrq]?$/)
    assert.ok(score)
    return { score, best }
  }
  return { search, stop }
}
