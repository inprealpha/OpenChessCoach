// Generate the shallow reviews and prefix-only Maia forecasts. Long-running.
// Optional final argument limits each cohort to N games for a smoke test.
import { existsSync, readFileSync, appendFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const [repo, model, dir, limit] = process.argv.slice(2)
const load = (p) => import(pathToFileURL(resolve(repo, 'packages', p + '.ts')))
const { INITIAL_FEN, playSan, playUci, legalMoves, isCheck } = await load('shared/src/chess')
const { gradeMove, winningChances: wc, negateScore } = await load('shared/src/grader')
const { createNodeEngine } = await load('backend/src/engine/node-engine')
const { EngineService } = await load('backend/src/engine/service')
const { MaiaTemptingMoves } = await load('backend/src/tempting-moves/maia')
const { MAIA3_5M } = await load('backend/src/tempting-moves/download')

const bytes = readFileSync(model)
assert.equal(createHash('sha256').update(bytes).digest('hex'), MAIA3_5M.sha256)
const maia = await MaiaTemptingMoves.load(bytes, 1)
const engine = new EngineService(() => createNodeEngine(1), { depth: 10, multiPv: 5 })
const read = (file) =>
  !existsSync(file) ? [] : readFileSync(file, 'utf8').split('\n').filter(Boolean).map(JSON.parse)
const append = (file, data) => appendFileSync(file, JSON.stringify(data) + '\n')
const file = (name) => resolve(dir, name)
const good = (grade) => grade === 'Best' || grade === 'Good'
const extraPath = file('expanded.jsonl')
const expanded = new Set(read(extraPath).map((r) => [r.p, r.g, r.i].join('/')))

async function prior(fen, candidates, prefix, rating, opponentRating, repeat, expansion) {
  const best = candidates[0]
  const sound = candidates.filter((c) =>
    good(
      gradeMove({
        best: best.score,
        played: c.score,
        isTopMove: c.uci === best.uci,
        givesMate: c.san.endsWith('#'),
      }).grade,
    ),
  )
  const before = wc(best.score)
  const q = {
    n: legalMoves(fen).length,
    check: isCheck(fen),
    before,
    gap: before - wc(candidates[1]?.score ?? best.score),
    sound: sound.length,
  }
  if (q.n < 2 || Math.abs(before) >= 0.9) return q
  for (const flat of repeat ? [false, true] : [false]) {
    const { moves: ranks, probabilities } = await maia.suggest({
      startFen: INITIAL_FEN,
      moves: prefix,
      rating: flat ? 1500 : rating,
      opponentRating: flat ? 1500 : opponentRating,
      count: 3,
    })
    const p = (c) => probabilities.get(c.uci) ?? 0
    const mass = (list) => list.reduce((v, c) => v + p(c), 0)
    if (flat) {
      q.flat = 1 - mass(sound)
      continue
    }
    Object.assign(q, {
      risk: 1 - mass(sound),
      unknown: 1 - mass(candidates),
      best: 1 - p(best),
      disagree: ranks[0] !== best.uci,
      top: ranks[0],
      natural: probabilities.get(ranks[0]),
      pBest: p(best),
      ranks,
      cover: candidates.map(p),
    })
    if (!expansion || expanded.has([expansion.p, expansion.g, expansion.i].join('/'))) continue
    const u = ranks.find((m) => !candidates.some((c) => c.uci === m))
    let delta = 0
    if (u) {
      const next = playUci(fen, u)
      const top = (await engine.analyse(next.fenAfter)).lines[0]
      const givesMate = next.san.endsWith('#')
      const played = top ? negateScore(top.score) : givesMate ? { mate: 1 } : { cp: 0 }
      const { grade, winLoss } = gradeMove({ best: best.score, played, isTopMove: false, givesMate })
      const prob = probabilities.get(u)
      delta = good(grade) ? prob : 0
      Object.assign(expansion, { mass: prob, loss: winLoss, grade })
    }
    append(extraPath, { ...expansion, delta })
  }
  return q
}

for (const repeat of [true, false]) {
  const games = JSON.parse(readFileSync(file(repeat ? 'sample.json' : 'fresh.json')))
  const labels = file(repeat ? 'grades.jsonl' : 'fresh-grades.jsonl')
  const forecasts = file(repeat ? 'prior.jsonl' : 'fresh-prior.jsonl')
  const done = read(forecasts).length
  const saved = read(labels)
  for (let i = done; i < Math.min(games.length, Number(limit ?? games.length)); i++) {
    const game = games[i]
    const { player, game: j, side, rating, opponentRating } = game
    let fen = INITIAL_FEN
    const ucis = game.moves
      .trim()
      .split(/\s+/)
      .map((san) => {
        const m = playSan(fen, san)
        assert.ok(m)
        fen = m.fenAfter
        return m.uci
      })
    const moves = saved[i]?.moves ?? (await engine.gradeGame(ucis))
    assert.deepEqual(
      moves.map((m) => m.uci),
      ucis,
    )
    if (!saved[i]) append(labels, { ...game, moves })
    const prefix = [],
      features = {}
    for (const m of moves) {
      if (m.side === side) {
        const extra = repeat && j >= 8 ? { p: player, g: j, i: m.ply } : null
        features[m.ply] = await prior(
          m.fenBefore,
          m.candidates,
          prefix,
          rating,
          opponentRating,
          repeat,
          extra,
        )
      }
      prefix.push(m.uci)
    }
    append(forecasts, { player, game: j, features })
    if (!((i + 1) % 16)) console.log(i + 1, 'of', games.length)
  }
}
await maia.close()
process.exit(0)
