// Optional second move generator. Reads ordinary capture probes and paired
// mate checks produced by boards.py. Requires the app’s installed rules dependency.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.argv[2]
if (!root) throw Error('Use boards.py --app BASE --second-rules')
const source = pathToFileURL(resolve(root,'packages/shared/src/chess.ts')).href
const {legalMoves,playUci} = await import(source)
const rows = JSON.parse(readFileSync(0,'utf8'))
let probes=0, multiple=0, defenses=0
for (const row of rows) {
  const legal = legalMoves(row.fen).sort()
  if (row.origins) {
    const actual = row.origins.map(from => legal.includes(from+row.target))
    assert.deepEqual(actual,row.valid)
    probes += actual.length
  }
  if (row.mates) {
    assert.deepEqual(legal,Object.keys(row.mates).sort())
    multiple++
    for (const m of legal) {
      const position = playUci(row.fen,m).fenAfter
      const finishes = legalMoves(position).filter(reply => playUci(position,reply).san.endsWith('#'))
      assert.deepEqual(finishes.sort(),row.mates[m].sort())
      defenses++
    }
  }
}
assert.deepEqual([probes,multiple,defenses],[1071,49,116])
console.log('App rules cross-check passed', {probes,multiple,defenses})
