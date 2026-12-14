// Synthetic headers. No games, moves, model or account are needed.
import { DatabaseSync } from 'node:sqlite'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const load = (name) => import(pathToFileURL(resolve(process.argv[2], 'packages/backend/src', name + '.ts')))
const { MIGRATIONS } = await load('db')
const { gamePitch, gameRatings } = await load('game-pitch')
const db = new DatabaseSync(':memory:')
for (const migration of MIGRATIONS) db.exec(migration)
db.exec('UPDATE profile SET level_from_games=1')
for (const pool of ['Classical', 'Rapid']) {
  const game = {
    source: 'lichess',
    playerSide: 'white',
    white: 'White',
    black: 'Black',
    pgn: '[Event "Rated ' + pool + ' game"]\n[TimeControl "600+0"]\n[WhiteElo "1700"]\n[BlackElo "1600"]\n',
  }
  assert.equal(gameRatings(game).pool, pool.toLowerCase())
  const { maia } = gamePitch(db, game)
  assert.equal(maia.rating, pool === 'Rapid' ? 1700 : undefined)
  assert.equal(maia.opponentRating, pool === 'Rapid' ? 1600 : undefined)
  console.log(pool, maia.rating ?? 'no converted rating')
}
db.close()
