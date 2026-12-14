// Replay the branch’s backend selector against synthetic, isolated database rows.
// No actual grade, played score or game result enters the review candidates.
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, appendFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const [repo, modelFile, gameFile, out, depthFile] = process.argv.slice(2)
const load = (p) => import(pathToFileURL(resolve(repo, 'packages', p + '.ts')))
const { INITIAL_FEN } = await load('shared/src/chess')
const { MIGRATIONS } = await load('backend/src/db')
const { FakeClock } = await load('backend/src/clock')
const { choices, nextTurn } = await load('backend/src/practice')
const { getGame } = await load('backend/src/games')
const { TemptingMovesService } = await load('backend/src/tempting-moves/service')
const { MAIA3_5M } = await load('backend/src/tempting-moves/download')

const read = (path) =>
  !path || !existsSync(path)
    ? []
    : readFileSync(path, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((s) => JSON.parse(s))
assert.equal(createHash('sha256').update(readFileSync(modelFile)).digest('hex'), MAIA3_5M.sha256)
const games = read(gameFile)
const depth = new Map(read(depthFile).map((r) => [r.i, r.roots]))
const done = new Set(read(out).map((r) => r.i))
if (depthFile && !depth.size) throw Error('Expected D14 roots')
const options = {
  local: { downloader: { path: modelFile, state: () => ({ model: 'ready' }), stop: () => {} }, threads: 1 },
  fallback: {
    name: 'fake',
    suggest: () => {
      throw Error('Unexpected fallback')
    },
  },
}
const warm = new TemptingMovesService(options)
const cold = new TemptingMovesService(options)
const first = await warm.suggestMaia({ startFen: INITIAL_FEN, moves: [] })
assert.ok(first?.probabilities)
const clock = new FakeClock()
const signal = new AbortController().signal
const db = new DatabaseSync(':memory:')
for (const migration of MIGRATIONS) db.exec(migration)
const addGame = db.prepare(`INSERT INTO games (id,kind,source,source_id,pgn,start_fen,moves,
  white,black,player_side,result,opening,played_at,imported_at)
  VALUES(1,'imported','lichess','fixture',?,?,?,'White','Black',?,'1/2-1/2','','2000','2000')`)
const addGrade = db.prepare(`INSERT INTO graded_moves(game_id,ply,side,uci,san,grade,win_loss,data)
  VALUES (1,?,?,'','','Best',0,?)`)
const clear = () => db.exec('DELETE FROM practice_offers')
const counters = { n: 0, ratedCalls: 0, neutralCalls: 0 }
for (const [i, g] of games.entries()) {
  if (done.has(i) || (depthFile && !depth.has(i))) continue
  db.exec('DELETE FROM practice_offers; DELETE FROM graded_moves; DELETE FROM reviews; DELETE FROM games')
  const [w, b] = g.side === 'white' ? [g.rating, g.opponentRating] : [g.opponentRating, g.rating]
  const headers = '[Event "Rated Rapid game"]\n[WhiteElo "' + w + '"]\n[BlackElo "' + b + '"]\n'
  const ucis = g.moves.map((m) => m.uci)
  addGame.run(headers, INITIAL_FEN, ucis.join(' '), g.side)
  const result = { i }
  async function test(key, svc, useRating, reviewed) {
    clear()
    db.prepare('UPDATE profile SET level_from_games=?').run(Number(useRating))
    const calls = []
    const temptingMoves = {
      status: () => svc.status(),
      async suggestMaia(req, opts) {
        assert.equal(opts.skipColdStart, true)
        assert.equal(req.rating, useRating ? g.rating : undefined)
        assert.equal(req.opponentRating, useRating ? g.opponentRating : undefined)
        assert.deepEqual(req.moves, ucis.slice(0, req.moves.length))
        const r = await svc.suggestMaia(req, opts)
        if (svc === cold) assert.equal(r, undefined)
        else assert.ok(r?.probabilities)
        if (r) calls.push(req.moves.length + 1)
        return r
      },
    }
    const app = { db, clock, temptingMoves }
    const { turn } = await nextTurn(app, signal)
    if (!reviewed || svc === cold) assert.equal(calls.length, 0)
    assert.ok(calls.length <= 4)
    const count = calls.length
    const repeat = await nextTurn(app, signal)
    assert.deepEqual(repeat.turn, turn)
    assert.equal(calls.length, count)
    result[key] = turn?.ply ?? null
    if (svc === warm) result[key + 'Calls'] = count
  }
  await test('unreviewed', cold, false, false)
  const plain = choices(db, getGame(db, 1), new Set(), false)
  if (depthFile)
    assert.deepEqual(
      plain.map((c) => c.ply),
      Object.keys(depth.get(i)).map(Number),
    )
  db.exec("INSERT INTO reviews (game_id,created_at,moments) VALUES (1,'2000','[]')")
  for (const m of g.moves) {
    const candidates = depthFile ? depth.get(i)[m.ply] : m.candidates
    addGrade.run(m.ply, m.side, JSON.stringify({ candidates }))
  }
  result.n = choices(db, getGame(db, 1), new Set(), true).length
  result.nUnreviewed = plain.length
  await test('cheap', cold, true, true)
  await test('warm', warm, true, true)
  await test('neutral', warm, false, true)
  assert.equal(result.warmCalls, result.neutralCalls)
  appendFileSync(out, JSON.stringify(result) + '\n')
  counters.n++
  counters.ratedCalls += result.warmCalls
  counters.neutralCalls += result.neutralCalls
  if (!(counters.n % 32)) console.log(counters)
}
await warm.close()
await cold.close()
db.close()
console.log('Finished', counters)
