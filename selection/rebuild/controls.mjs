// Exploratory sensitivity. Repeat the same alternatives using D14 inputs.
// Retain the original hash draw and rating settings. No answers enter the scores.
import { readFileSync, existsSync, appendFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const [repo, model, dir] = process.argv.slice(2)
const load = (path) => import(pathToFileURL(resolve(repo, 'packages', path + '.ts')))
const { INITIAL_FEN, isCheck, legalMoves } = await load('shared/src/chess')
const { gradeMove, winningChances } = await load('shared/src/grader')
const { MaiaTemptingMoves } = await load('backend/src/tempting-moves/maia')
const { MAIA3_5M } = await load('backend/src/tempting-moves/download')
const bytes = readFileSync(model)
assert.equal(createHash('sha256').update(bytes).digest('hex'), MAIA3_5M.sha256)
const maia = await MaiaTemptingMoves.load(bytes, 1)
const file = (name) => resolve(dir, name)
const read = (name) =>
  !existsSync(file(name))
    ? []
    : readFileSync(file(name), 'utf8').split('\n').filter(Boolean).map(JSON.parse)
const games = read('fresh-grades.jsonl')
const { omittedRate } = JSON.parse(readFileSync(file('requests.json')))
assert.ok(omittedRate > 0 && omittedRate < 1)
const check = new Map(read('picks14.jsonl').map((v) => [v.i, v]))
const done = new Set(read('controls14.jsonl').map((v) => v.i))
const pick = (x) => x?.ply ?? null
const choose = (order, k, name) => order.slice(0, k).sort((a, b) => b[name] - a[name])[0]

for (const { i, roots } of read('reselected.jsonl')) {
  if (done.has(i) || !check.has(i)) continue
  const g = games[i]
  const options = []
  for (const [s, pool] of Object.entries(roots)) {
    if (pool.length < 2 || Math.abs(winningChances(pool[0].score)) >= 0.9) continue
    const ply = Number(s)
    const { fenAfter: fen, san: last } = g.moves[ply - 2]
    const capture = !isCheck(fen) && last.includes('x')
    const n = legalMoves(fen).length
    const gap = winningChances(pool[0].score) - winningChances(pool[1].score)
    const grades = pool.map((c) =>
      gradeMove({
        best: pool[0].score,
        played: c.score,
        isTopMove: pool[0].uci === c.uci,
        givesMate: c.san.endsWith('#'),
      }),
    )
    const good = grades.map((r) => ['Best', 'Good'].includes(r.grade))
    const count = good.filter(Boolean).length
    options.push({ ply, capture, gap, count, share: count / n, pool, grades, good })
  }
  const recent = options.toSorted((a, b) => a.share - b.share)
  const prior = options.toSorted((a, b) => a.count - b.count || b.gap - a.gap)
  const union = new Set([...recent.slice(0, 4), ...prior.slice(0, 4)])
  for (const entry of union) {
    const moves = g.moves.slice(0, entry.ply - 1).map((m) => m.uci)
    const forecast = await maia.suggest({
      startFen: INITIAL_FEN,
      moves,
      rating: g.rating,
      opponentRating: g.opponentRating,
    })
    const p = entry.pool.map((c) => forecast.probabilities.get(c.uci) ?? 0)
    entry.mass = p.reduce((v, x, j) => v + (entry.good[j] ? 0 : x), 0)
    entry.inclusive = 1 - p.reduce((v, x, j) => v + (entry.good[j] ? x : 0), 0)
    entry.blend = entry.mass + omittedRate * (1 - p.reduce((v, x) => v + x, 0))
    entry.cost = p.reduce((v, x, j) => v + (x * entry.grades[j].winLoss) / 2, 0)
  }
  const rnd =
    createHash('sha256')
      .update('occ-fresh-uniform-1|' + i)
      .digest()
      .readUInt32BE() /
    2 ** 32
  const selected = {
    first: pick(options[0]),
    capture: pick(options.find((x) => x.capture) ?? options[Math.floor(options.length / 2)]),
    uniform: pick(options[Math.floor(rnd * options.length)]),
    width: pick(prior[0]),
    oldWarm: pick(choose(prior, 4, 'mass')),
    cheap: pick(recent[0]),
    warm: pick(choose(recent, 4, 'mass')),
    two: pick(choose(recent, 2, 'mass')),
    loss: pick(choose(recent, 4, 'cost')),
    inclusive: pick(choose(recent, 4, 'inclusive')),
    blend: pick(choose(recent, 4, 'blend')),
  }
  assert.equal(check.get(i).n, options.length)
  assert.equal(selected.cheap, check.get(i).cheap)
  assert.equal(selected.warm, check.get(i).warm)
  appendFileSync(file('controls14.jsonl'), JSON.stringify({ i, selected }) + '\n')
  done.add(i)
}
console.log('Verified D14 selectors', done.size)
await maia.close()
process.exit(0)
