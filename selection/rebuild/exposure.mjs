// A deterministic scheduling test. Use the original game move and reply as
// scripted inputs, keeping the first move. Nothing here is a human attempt.
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const [repo, dir] = process.argv.slice(2)
const load = (p) => import(pathToFileURL(resolve(repo, 'packages', p + '.ts')))
const { INITIAL_FEN, outcomeOfLine } = await load('shared/src/chess')
const { MIGRATIONS } = await load('backend/src/db')
const { FakeClock } = await load('backend/src/clock')
const { nextTurn, due } = await load('backend/src/practice')
const { checkTurn } = await load('backend/src/practice-check')
const { EngineService } = await load('backend/src/engine/service')
const { createNodeEngine } = await load('backend/src/engine/node-engine')
const desktopEngine = new EngineService(() => createNodeEngine(1), { depth: 10, multiPv: 5 })
const signal = new AbortController().signal
const day = 86400000
const meta = JSON.parse(readFileSync(resolve(dir, 'sample.json')))
const series = readFileSync(resolve(dir, 'grades.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
const db = new DatabaseSync(':memory:')
db.exec('PRAGMA foreign_keys=ON')
for (const migration of MIGRATIONS) db.exec(migration)
const insert = db.prepare(`INSERT INTO games (id,kind,source,source_id,pgn,start_fen,moves,
  white,black,player_side,result,opening,played_at,imported_at)
  VALUES(?,'imported','pgn',?,'',?,?,'White','Black',?,'1/2-1/2','','2000','2000')`)
const review = db.prepare("INSERT INTO reviews (game_id,created_at,moments) VALUES (?,'2000','[]')")
const move = db.prepare(`INSERT INTO graded_moves (game_id,ply,side,uci,san,grade,win_loss,data)
  VALUES (?,?,?,?,?,?,?,?)`)
function add(idx, id = idx + 1) {
  const g = series[idx]
  insert.run(id, String(id), INITIAL_FEN, g.moves.map((m) => m.uci).join(' '), g.side)
  db.prepare('UPDATE games SET played_at=? WHERE id=?').run(new Date(meta[idx].stamp).toISOString(), id)
  review.run(id)
  for (const m of g.moves) move.run(id, m.ply, m.side, m.uci, m.san, m.grade, m.winLoss, JSON.stringify(m))
}
const counts = {
  accounts: 0,
  offered: 0,
  noRecordedReply: 0,
  terminal: 0,
  uncertain: 0,
  due: 0,
  backlog: 0,
  duplicateBlocked: 0,
  openBlocked: 0,
  newGame24h: 0,
  reload: 0,
}
for (let p = 16; p < 48; p++) {
  counts.accounts++
  const start = p * 12
  db.exec('DELETE FROM games')
  const cutoff = Math.max(...meta.slice(start, start + 8).map((g) => g.finish))
  const clock = new FakeClock(new Date(cutoff))
  const app = { db, clock, desktopEngine, temptingMoves: { status: () => ({ source: 'fake' }) } }
  for (let j = 0; j < 8; j++) add(start + j)
  const { turn } = await nextTurn(app, signal)
  if (!turn) continue
  counts.offered++
  const { gameId, ply } = turn
  const m = series[gameId - 1].moves
  const first = m[ply - 1].uci
  const ends = outcomeOfLine(INITIAL_FEN, m.slice(0, ply))
  if (!ends && !m[ply]) {
    counts.noRecordedReply++
    continue
  }
  const reply = ends ? null : m[ply].uci
  const attempt = { gameId, ply, followUpOf: null, first, reply, final: first }
  const result = await checkTurn(app, attempt, signal, () => true)
  clock.advance(day - 1)
  assert.equal(due(db, clock).length, 0)
  clock.advance(1)
  if (ends || result.disagreement) {
    if (ends) counts.terminal++
    if (result.disagreement) counts.uncertain++
    assert.equal(due(db, clock).length, 0)
    continue
  }
  assert.equal(due(db, clock).length, 1)
  counts.due++
  db.exec('SAVEPOINT archive')
  const offer = (await nextTurn(app, signal)).turn
  if (offer?.followUpOf) {
    assert.notEqual(gameId, offer.gameId)
    counts.backlog++
    assert.deepEqual((await nextTurn(app, signal)).turn, offer)
    counts.reload++
    // Leave just this second game with an unfinished ordinary prompt.
    db.exec('ROLLBACK TO archive')
    db.prepare('DELETE FROM games WHERE id NOT IN (?,?)').run(gameId, offer.gameId)
    clock.advance(-1)
    const open = (await nextTurn(app, signal)).turn
    assert.equal(open.gameId, offer.gameId)
    assert.equal(open.followUpOf, null)
    clock.advance(1)
    assert.equal((await nextTurn(app, signal)).turn?.followUpOf ?? null, null)
    counts.openBlocked++
  }
  db.exec('ROLLBACK TO archive')
  db.prepare('DELETE FROM games WHERE id<>?').run(gameId)
  add(gameId - 1, 1000)
  assert.equal((await nextTurn(app, signal)).turn?.followUpOf ?? null, null)
  counts.duplicateBlocked++
  db.exec('ROLLBACK TO archive; RELEASE archive')
  db.prepare('DELETE FROM games WHERE id<>?').run(gameId)
  for (let j = 8; j < 12; j++) {
    if (meta[start + j].stamp >= cutoff + day) add(start + j)
  }
  clock.set(new Date(Math.max(cutoff + day, ...meta.slice(start + 8, start + 12).map((g) => g.finish))))
  if ((await nextTurn(app, signal)).turn?.followUpOf) counts.newGame24h++
}
db.close()
writeFileSync(resolve(dir, 'scheduler.json'), JSON.stringify(counts))
console.log(counts)
process.exit(0)
