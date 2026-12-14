// Exploratory cost check. Re-score only the provisional leader. Each score can
// only go down, so an already checked leader is the fully evaluated winner.
import { readFileSync, existsSync, appendFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
const [repo, model, dir] = process.argv.slice(2)
const load = (p) => import(pathToFileURL(resolve(repo, 'packages', p + '.ts')))
const { INITIAL_FEN, playUci } = await load('shared/src/chess')
const { gradeMove, negateScore } = await load('shared/src/grader')
const { createNodeEngine } = await load('backend/src/engine/node-engine')
const { EngineService } = await load('backend/src/engine/service')
const { MaiaTemptingMoves } = await load('backend/src/tempting-moves/maia')
const { MAIA3_5M } = await load('backend/src/tempting-moves/download')
const bytes = readFileSync(model)
assert.equal(createHash('sha256').update(bytes).digest('hex'), MAIA3_5M.sha256)
const maia = await MaiaTemptingMoves.load(bytes, 1)
const engine = new EngineService(() => createNodeEngine(1), { depth: 10, multiPv: 5 })
const file = (name) => resolve(dir, name)
const read = (name) =>
  !existsSync(file(name))
    ? []
    : readFileSync(file(name), 'utf8').split('\n').filter(Boolean).map(JSON.parse)
const games = read('fresh-grades.jsonl')
const priors = read('fresh-prior.jsonl')
const shortlists = JSON.parse(readFileSync(file('requests.json'))).shortlists
const done = new Set(read('probe.jsonl').map((r) => r.i))
for (const [i, plies] of shortlists.entries()) {
  if (done.has(i)) continue
  const g = games[i]
  const scored = []
  for (const ply of plies) {
    const q = priors[i].features[ply]
    const m = g.moves[ply - 1]
    const moves = g.moves.slice(0, ply - 1).map((x) => x.uci)
    const forecast = await maia.suggest({
      startFen: INITIAL_FEN,
      moves,
      rating: g.rating,
      opponentRating: g.opponentRating,
      count: 3,
    })
    assert.deepEqual(forecast.moves, q.ranks)
    const missing = q.ranks.find((u) => !m.candidates.some((c) => c.uci === u))
    scored.push({ ply, m, missing, p: forecast.probabilities.get(missing), score: q.risk, seen: false })
  }
  const leader = () => scored.reduce((a, b) => (a.score >= b.score ? a : b))
  const result = { i, inclusive: leader().ply, probes: 0, sound: 0 }
  for (;;) {
    const x = leader()
    if (x.seen || !x.missing) break
    const next = playUci(x.m.fenBefore, x.missing)
    const top = (await engine.analyse(next.fenAfter)).lines[0]
    const givesMate = next.san.endsWith('#')
    const played = top ? negateScore(top.score) : givesMate ? { mate: 1 } : { cp: 0 }
    const { grade } = gradeMove({ best: x.m.candidates[0].score, played, isTopMove: false, givesMate })
    if (grade === 'Best' || grade === 'Good') {
      x.score -= x.p
      result.sound++
    }
    x.seen = true
    result.probes++
    if (result.probes === 1) result.once = leader().ply
  }
  result.probed = leader().ply
  result.once ??= result.probed
  appendFileSync(file('probe.jsonl'), JSON.stringify(result) + '\n')
}
await maia.close()
process.exit(0)
