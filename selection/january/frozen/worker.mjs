// D14 choices are complete before any recorded move enters the separate judge.
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { judge } from './native.mjs'

const [repo, model, sf, infile, out, stamp, indices] = process.argv.slice(2)
const load = (name) => import(pathToFileURL(resolve(repo, 'packages', name + '.ts')))
const { INITIAL_FEN, playSan, positionKey, outcomeOf, outcomeOfLine, positionFromFen, legalMoves } =
  await load('shared/src/chess')
const { gradeFromAnalyses } = await load('shared/src/analysis')
const { gradeMove, winningChances, negateScore } = await load('shared/src/grader')
const { createNodeEngine } = await load('backend/src/engine/node-engine')
const { EngineService } = await load('backend/src/engine/service')
const { MaiaTemptingMoves } = await load('backend/src/tempting-moves/maia')
const { MAIA3_5M } = await load('backend/src/tempting-moves/download')
const games = JSON.parse(readFileSync(infile)).games
const bytes = readFileSync(model)
assert.equal(createHash('sha256').update(bytes).digest('hex'), MAIA3_5M.sha256)
const ai = await MaiaTemptingMoves.load(bytes, 1)
const engine = new EngineService(() => createNodeEngine(1), { depth: 14, multiPv: 5 })
const native = await judge(sf)
const weight = 484 / 889

async function options(history, side) {
  const seen = new Map([[positionKey(INITIAL_FEN), 1]])
  const list = []
  let roots = 0
  for (let ply = 2; ply <= Math.min(history.length, 160); ply++) {
    const fen = history[ply - 2].fenAfter
    const key = positionKey(fen)
    const count = (seen.get(key) ?? 0) + 1
    seen.set(key, count)
    const end = outcomeOf(fen)
    if (count >= 5 || (end && (end.reason !== 'draw' || positionFromFen(fen).halfmoves >= 150))) break
    if (ply < 9 || count > 1 || end || (ply % 2 === 1 ? 'white' : 'black') !== side) continue
    const legal = legalMoves(fen).length
    if (legal < 2) continue
    roots++
    const before = await engine.analyse(fen)
    const context = { startFen: INITIAL_FEN, moves: history.slice(0, ply - 1) }
    // A listed witness reconstructs the candidate grades, including repetitions.
    const candidates = gradeFromAnalyses(ply, before.lines[0].pv[0], before, undefined, context).candidates
    if (candidates.length < 2 || Math.abs(winningChances(candidates[0].score)) >= 0.9) continue
    const bad = candidates.map((c) => {
      const { grade } = gradeMove({
        best: candidates[0].score,
        played: c.score,
        isTopMove: c.uci === candidates[0].uci,
        givesMate: c.san.endsWith('#'),
      })
      return !['Best', 'Good'].includes(grade)
    })
    const good = bad.filter((x) => !x).length
    list.push({ ply, legal, good, share: good / legal, bad, candidates })
  }
  return { list, roots }
}

async function select(index, game, history) {
  const { list, roots } = await options(history, game.side)
  const n = list.length
  const short = list.toSorted((a, b) => a.share - b.share || a.ply - b.ply).slice(0, 4)
  const random =
    createHash('sha256')
      .update('OpenChessCoach-2013-uniform-v1|' + index)
      .digest()
      .readUInt32BE() /
    2 ** 32
  for (const o of short) {
    const moves = history.slice(0, o.ply - 1).map((m) => m.uci)
    for (const mode of ['rated', 'flat']) {
      if (n === 1) {
        o[mode] = { listed: 0, missing: 0 }
        continue
      }
      const f = await ai.suggest({
        startFen: INITIAL_FEN,
        moves,
        rating: mode === 'rated' ? game.rating : 1500,
        opponentRating: mode === 'rated' ? game.opponentRating : 1500,
      })
      const p = o.candidates.map((c) => f.probabilities.get(c.uci) ?? 0)
      const listed = p.reduce((s, q, i) => s + (o.bad[i] ? q : 0), 0)
      const missing = 1 - p.reduce((s, q) => s + q, 0)
      assert.ok(missing >= -1e-10 && listed + missing <= 1 + 1e-10)
      o[mode] = { listed, missing }
    }
  }
  const by = (mode, coef, skip = false) => {
    let best = short[0],
      high = 0
    for (const x of short) {
      if (skip && !x.bad.some(Boolean)) continue
      const score = x[mode].listed + coef * x[mode].missing
      if (score > high) {
        best = x
        high = score
      }
    }
    return best?.ply ?? null
  }
  const picks = {
    uniform: list[Math.floor(random * n)]?.ply ?? null,
    share: short[0]?.ply ?? null,
    listed: by('rated', 0, true),
    weighted: by('rated', weight),
    all: by('rated', 1),
    matched: by('rated', weight, true),
    flatListed: by('flat', 0, true),
    flatWeighted: by('flat', weight),
  }
  const chosen = new Map(list.filter((o) => Object.values(picks).includes(o.ply)).map((o) => [o.ply, o]))
  const offers = short.map(({ ply, legal, good, bad, rated, flat }) => ({
    ply,
    legal,
    good,
    hasError: bad.some(Boolean),
    rated,
    flat,
  }))
  return { chosen, summary: { index, band: game.band, roots, n, offers, picks } }
}

async function evaluate(history, option) {
  const ply = option.ply
  const actual = history[ply - 1]
  const seen = option.candidates.some((c) => c.uci === actual.uci)
  const before = await native.search(history[ply - 2].fenAfter)
  const end = outcomeOfLine(INITIAL_FEN, history.slice(0, ply))
  const givesMate = end?.reason === 'checkmate'
  const played = end
    ? givesMate
      ? { mate: 1 }
      : { cp: 0 }
    : negateScore((await native.search(actual.fenAfter)).score)
  const top = actual.uci === before.best
  const { grade, winLoss } = gradeMove({ best: before.score, played, isTopMove: top, givesMate })
  return { seen, best: before.score, played, top, givesMate, grade, loss: winLoss / 2 }
}

try {
  for (const index of indices.split(',').map(Number)) {
    const target = resolve(out, index + '.json')
    if (existsSync(target)) continue
    const g = games[index]
    let fen = INITIAL_FEN
    const history = g.moves
      .trim()
      .split(/\s+/)
      .map((san) => {
        const m = playSan(fen, san)
        if (!m) throw new Error('Invalid SAN in input row ' + index)
        fen = m.fenAfter
        return m
      })
    const { chosen, summary } = await select(index, g, history)
    const labels = {}
    for (const [ply, option] of chosen) labels[ply] = await evaluate(history, option)
    const temp = target + '.' + process.pid + '.part'
    writeFileSync(temp, JSON.stringify({ stamp, ...summary, labels }) + '\n')
    renameSync(temp, target)
  }
} finally {
  native.stop()
  await ai.close()
}
process.exit(0)
