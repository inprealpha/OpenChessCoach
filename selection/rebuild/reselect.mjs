// Exploratory. Rebuild the roots used for selection, including D10 exclusions.
// Use reviewed candidates only. The choice's recorded answer is not graded here.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, appendFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const [repo, gamesPath, output, cachePath, count = '256'] = process.argv.slice(2)
const occ = (path) => import(pathToFileURL(resolve(repo, 'packages', path + '.ts')))
const { INITIAL_FEN, playLine } = await occ('shared/src/chess')
const { gradeFromAnalyses } = await occ('shared/src/analysis')
const { choices } = await occ('backend/src/practice')
const { createNodeEngine } = await occ('backend/src/engine/node-engine')
const { EngineService } = await occ('backend/src/engine/service')
const engine = new EngineService(() => createNodeEngine(1), { depth: 14, multiPv: 5 })

const read = (path) =>
  !path || !existsSync(path)
    ? []
    : readFileSync(path, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((s) => JSON.parse(s))
const games = read(gamesPath)
if (games.length !== 256) throw Error('Expected 256 additional games')
const done = new Set(read(output).map((r) => r.i))
const cache = new Map()
for (const item of read(cachePath)) {
  if (!item.start || item.start.depth !== 14 || item.f !== item.start.fen) throw Error('Invalid D14 cache')
  cache.set(item.f, item.start)
}
const hash = (i) =>
  createHash('sha256')
    .update('OpenChessCoach-reselect-v1|' + i)
    .digest('hex')
const byBand = [0, 1, 2, 3].map((band) =>
  games.flatMap((g, i) => (g.band === band ? [i] : [])).sort((i, j) => hash(i).localeCompare(hash(j))),
)
if (![64, 256].includes(Number(count))) throw Error('Choose 64 or 256 games')
const subset = Array.from({ length: Number(count) / 4 }, (_, j) => byBand.map((xs) => xs[j])).flat()
let n = 0,
  fresh = 0
const begin = Date.now()
for (const i of subset) {
  if (done.has(i)) continue
  const g = games[i]
  const ucis = g.moves.map((m) => (typeof m === 'string' ? m : m.uci))
  const game = { id: 1, startFen: INITIAL_FEN, moves: ucis, playerSide: g.side, hasReview: false }
  const history = playLine(INITIAL_FEN, ucis)
  const roots = {}
  for (const { ply, last } of choices(null, game, new Set(), false)) {
    const fen = last.fenAfter
    const start = cache.get(fen) ?? (await engine.analyse(fen))
    if (!cache.has(fen)) fresh++
    // Any listed legal move suffices to reconstruct the draw-adjusted list.
    const witness = start.lines[0].pv[0]
    const context = { startFen: INITIAL_FEN, moves: history.slice(0, ply - 1) }
    roots[ply] = gradeFromAnalyses(ply, witness, start, undefined, context).candidates
    n++
  }
  appendFileSync(output, JSON.stringify({ i, roots }) + '\n')
  done.add(i)
  console.log(
    done.size,
    'of',
    subset.length,
    'games,',
    n,
    'roots,',
    fresh,
    'uncached,',
    (Date.now() - begin) / 1000,
    'seconds',
  )
}
process.exit(0)
