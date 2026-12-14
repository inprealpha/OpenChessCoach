// Exact deployed implementation for the parity check. All inputs are synthetic.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const repo = process.env.OCC_REPO
const load = name => import(pathToFileURL(resolve(repo, 'packages', name + '.ts')))
const { INITIAL_FEN } = await load('shared/src/chess')
const { MaiaTemptingMoves } = await load('backend/src/tempting-moves/maia')
const { MAIA3_5M } = await load('backend/src/tempting-moves/download')
const bytes = readFileSync(process.env.OCC_MAIA)
assert.equal(createHash('sha256').update(bytes).digest('hex'), MAIA3_5M.sha256)
const ai = await MaiaTemptingMoves.load(bytes, 1)
const rows = JSON.parse(readFileSync(0, 'utf8'))
const result = []
try {
  for (const [moves, rating, opponentRating] of rows) {
    const out = await ai.suggest({ startFen: INITIAL_FEN, moves, rating, opponentRating })
    result.push(Object.fromEntries(out.probabilities))
  }
} finally {
  await ai.close()
}
process.stdout.write(JSON.stringify(result))
