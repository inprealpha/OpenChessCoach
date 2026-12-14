// Rebuild the fixed selections at D14 and their flagged subset at D18.
// Rebuild the separate horizon sample at D14, D16 and D18.
// Pass "direct" to score the new selections made with the D14 candidates.
import { readFileSync, existsSync, appendFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const [repo, dir, mode] = process.argv.slice(2)
assert.ok(!mode || mode === 'direct')
const direct = mode === 'direct'
const load = (p) => import(pathToFileURL(resolve(repo, 'packages', p + '.ts')))
const { INITIAL_FEN, outcomeOfLine } = await load('shared/src/chess')
const { gradeFromAnalyses } = await load('shared/src/analysis')
const { gradeMove, winningChances: wc, negateScore: neg, scoreToCp: cp } = await load('shared/src/grader')
const { createNodeEngine } = await load('backend/src/engine/node-engine')
const { EngineService } = await load('backend/src/engine/service')
const { searchesDisagree } = await load('backend/src/practice-check')
const read = (file) =>
  !existsSync(file) ? [] : readFileSync(file, 'utf8').split('\n').filter(Boolean).map(JSON.parse)
const file = (name) => resolve(dir, name)
const tasks = JSON.parse(readFileSync(file('requests.json')))
const games = read(file('fresh-grades.jsonl'))
const sound = (x) => x === 'Best' || x === 'Good'

// Reselected pick sets contain one or more turns per game. They overlap with
// the earlier union. Reuse both analyses when present. For a genuinely new
// selection the before-move candidates have already been searched at D14.
const roots = new Map()
function newSelections() {
  const controls = new Map(read(file('controls14.jsonl')).map((r) => [r.i, r.selected]))
  const results = new Map(read(file('reselected.jsonl')).map((r) => [r.i, r.roots]))
  const selections = []
  const picks = read(file('picks14.jsonl'))
  assert.equal(picks.length, controls.size)
  for (const { i, warm, cheap, neutral } of picks) {
    assert.equal(controls.get(i).warm, warm)
    assert.equal(controls.get(i).cheap, cheap)
    for (const ply of new Set([...Object.values(controls.get(i)), neutral])) {
      if (ply == null) continue
      const { fenBefore: f, fenAfter: t, uci: u } = games[i].moves[ply - 1]
      const id = i + '-' + ply
      const pool = results.get(i)[ply]
      roots.set(id, pool)
      selections.push({ id, f, t, u })
    }
  }
  return selections
}

async function run(group, depth, cases) {
  const target = file(group + '-' + depth + '.jsonl')
  const prev = read(target)
  const known = new Set(prev.map((r) => r.id))
  assert.equal(known.size, prev.length)
  const cache = new Map((direct ? read(file('real-' + depth + '.jsonl')) : []).map((r) => [r.id, r]))
  const engine = new EngineService(() => createNodeEngine(1), { depth, multiPv: 5 })
  for (const r of cases) {
    if (known.has(r.id)) continue
    const old = cache.get(r.id)
    if (old) assert.ok(old.f === r.f && old.t === r.t && old.u === r.u)
    const start =
      old?.start ??
      (direct && depth === 14
        ? { fen: r.f, depth, lines: roots.get(r.id).map(({ pv, score }) => ({ pv, score, depth })) }
        : await engine.analyse(r.f))
    const after = old?.after ?? (await engine.analyse(r.t))
    const line = { ...r, start, after }
    appendFileSync(target, JSON.stringify(line) + '\n')
    prev.push(line)
    if (!(prev.length % 50)) console.log(group, depth, prev.length, 'of', cases.length)
  }
  const ids = new Set(cases.map((r) => r.id))
  assert.equal(ids.size, prev.length)
  assert.ok(prev.every((r) => ids.has(r.id) && r.start.fen === r.f && r.after.fen === r.t))
  return prev
}

function grade({ id, f, t, u, start, after }) {
  const [i, p] = id.split('-').map(Number)
  const moves = games[i].moves
  const m = moves[p - 1]
  assert.equal(m.fenBefore, f)
  assert.equal(m.uci, u)
  assert.equal(m.fenAfter, t)
  const context = { startFen: INITIAL_FEN, moves: moves.slice(0, p - 1) }
  const g = gradeFromAnalyses(p, u, start, after, context)
  if (direct && start.depth === 14) assert.deepEqual(g.candidates, roots.get(id))
  const path = moves.slice(0, p)
  const raw = outcomeOfLine(INITIAL_FEN, path) ? undefined : after.lines[0]?.score
  // Use the branch's strongest draw-adjusted response for direct reselection.
  // An arbitrary listed witness recovers that candidate list without using a
  // player's actual reply. The original fixed protocol used the raw search.
  const revised =
    raw &&
    gradeFromAnalyses(p + 1, after.lines[0].pv[0], after, undefined, { startFen: INITIAL_FEN, moves: path })
      .candidates[0].score
  const reply = direct ? revised : raw
  const drawAdjustment = !!raw && cp(raw) !== cp(revised)
  const other = g.candidates.find((c) => c.uci !== u)
  const value = reply ? neg(reply) : g.playedScore
  const top = !other || cp(other.score) <= cp(value)
  const adjusted = !reply
    ? g
    : gradeMove({
        best: top ? value : other.score,
        played: value,
        isTopMove: top,
        givesMate: false,
      })
  const missed = value.mate < 0 && !(g.playedScore.mate < 0)
  const clash = missed || Math.abs(wc(value) - wc(g.playedScore)) >= 0.2
  const flip = sound(g.grade) !== sound(adjusted.grade)
  if (reply) assert.equal(searchesDisagree(g, null, reply), clash || flip)
  return {
    id,
    grade: g.grade,
    harm: g.winLoss / 2,
    adjusted: adjusted.grade,
    missed,
    clash,
    flip,
    drawAdjustment,
  }
}
const group = direct ? 'direct' : 'real'
const fixed = await run(group, 14, direct ? newSelections() : tasks.real)
const labels = fixed.map(grade)
const check = labels.flatMap((r, j) => {
  if (!r.clash && !r.flip) return []
  const { id, f, t, u } = fixed[j]
  return [{ id, f, t, u }]
})
const deeper = (await run(group, 18, check)).map(grade)
writeFileSync(file(direct ? 'rerated.json' : 'relabeled.json'), JSON.stringify({ labels, deeper }))
console.log('Fixed and rechecked', labels.length, deeper.length)
if (!direct) for (const d of [14, 16, 18]) await run('horizon', d, tasks.horizon)
process.exit(0)
