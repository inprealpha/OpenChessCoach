// A protocol check on disposable copies of the app's public sample game.
// No account, download, settings change or explicit request to warm Maia.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const [repo, model, repetitions = '8', scratch, trial] = process.argv.slice(2)
const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
const packages = (file) => resolve(repo, 'packages', file + '.ts')
const load = (file) => import(pathToFileURL(packages(file)))
const now = () => performance.now()
const sum = (xs) => xs.reduce((a, b) => a + b, 0)

function runAll() {
  assert.ok(repo && model, 'Use node check.mjs /path/to/checkout /path/to/maia-5m.onnx [launches]')
  const n = Number(repetitions)
  assert.ok(Number.isInteger(n) && n >= 1)
  const selector = sha(packages('backend/src/practice'))
  assert.equal(selector, '946fd8fd1392cdd40635dc1e59e8618d3cce07e2d85a85620479465b1d1a699c')
  assert.equal(sha(join(repo, 'package-lock.json')), '738c220e208f12d3ec1b65b85ed6f03235d317d508b34cbd58603a6f9591d2f8')
  assert.equal(sha(model), '10ab0eeee51592dcf1593ccac0a8bd2d64d516e0191d384370ee74d129b472e9')
  const dir = mkdtempSync(join(tmpdir(), 'occ-offer-'))
  try {
    // Each measured launch has a new JS process, runtime, service and Engine.
    const run = (name) => {
      const child = spawnSync(process.execPath, [
        '--disable-warning=ExperimentalWarning', process.argv[1], repo, model, String(n), dir, String(name),
      ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
      assert.equal(child.status, 0, 'A fixture check failed')
      return JSON.parse(child.stdout)
    }
    const setup = run('seed')
    const launches = Array.from({ length: n }, (_, i) => run(i))
    const times = {}
    for (const result of launches) {
      for (const [name, values] of Object.entries(result)) (times[name] ??= []).push(...[values].flat())
    }
    for (const [name, values] of Object.entries(times)) {
      values.sort((a, b) => a - b)
      const quantile = (p) => Number(values[Math.ceil(values.length * p) - 1].toFixed(2))
      times[name] = { n: values.length, p50: quantile(0.5), p95: quantile(0.95) }
    }
    const result = {
      node: process.version, platform: process.platform, architecture: process.arch, coresAvailable: availableParallelism(),
      selectorFileSha256: selector, launches: n, setup,
      verified: { coldOffers: n, modelLoadsDuringNewReviews: n, warmOffers: n * 3, warmForecasts: n * 12, reopens: n * 4 },
      milliseconds: times,
    }
    console.log(JSON.stringify(result, null, 2))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

async function measure() {
  const { startVerifyInstance } = await load('backend/src/verify/instance')
  const { SAMPLE_GAME_PGN } = await load('shared/src/sample-game')
  const { parseSinglePgn, makeSimplePgn } = await load('shared/src/pgn')
  const { CoachClient } = await load('backend/src/client')
  const { ModelDownloader } = await load('backend/src/tempting-moves/download')
  const { TemptingMovesService } = await load('backend/src/tempting-moves/service')
  const { MaiaTemptingMoves } = await load('backend/src/tempting-moves/maia')
  const { DEFAULT_RATING } = await load('backend/src/tempting-moves/port')
  const { DB_FILE } = await load('backend/src/db')
  const dataDir = join(scratch, trial)
  mkdirSync(dataDir)
  if (trial !== 'seed') copyFileSync(join(scratch, 'seed', DB_FILE), join(dataDir, DB_FILE))
  const dir = join(dataDir, 'models')
  mkdirSync(dir)
  const downloader = new ModelDownloader({ dir, fetch: async () => assert.fail('Unexpected download') })
  copyFileSync(model, downloader.path)

  const times = { reopen: [] }
  let loads = 0, remote = 0, analyses = 0
  const reviewForecasts = [], forecasts = [], attempts = []
  const service = new TemptingMovesService({
    local: {
      downloader,
      // The service invokes this loader lazily, as in the normal desktop app.
      async load(bytes) {
        loads++
        const start = now()
        const m = await MaiaTemptingMoves.load(bytes, 1)
        times.runtimeAndSession = now() - start
        return m
      },
    },
    fallback: { name: 'fake', async suggest() { remote++; throw Error('Unexpected fallback') } },
  })
  // Observe only requests the real handlers make. Keep no boards or responses.
  const reviewGuess = service.suggest.bind(service)
  service.suggest = async (req, compare) => {
    const start = now()
    const result = await reviewGuess(req, compare)
    reviewForecasts.push(now() - start)
    assert.equal(result.source, 'maia')
    assert.equal(compare, false)
    assert.equal(req.rating, 1500)
    assert.equal(req.opponentRating, 1500)
    return result
  }
  const localGuess = service.suggestMaia.bind(service)
  service.suggestMaia = async (req, options) => {
    assert.equal(options.skipColdStart, true)
    assert.equal(req.rating ?? DEFAULT_RATING, 1500)
    assert.equal(req.opponentRating ?? req.rating ?? DEFAULT_RATING, 1500)
    attempts.push(req.moves.length + 1)
    const start = now()
    const answer = await localGuess(req, options)
    if (answer?.probabilities) forecasts.push(now() - start)
    return answer
  }
  const start = now()
  const app = await startVerifyInstance({ seed: 'empty', dataDir, chunkDelayMs: 0, temptingMoves: service })
  times.fixtureStart = now() - start
  const check = now()
  service.start()
  times.modelFileCheck = now() - check
  assert.equal(service.status().source, 'maia')
  assert.equal(loads, 0)
  const { db, context } = app.app
  const analyse = context.desktopEngine.analyse.bind(context.desktopEngine)
  context.desktopEngine.analyse = (...args) => { analyses++; return analyse(...args) }
  const c = await CoachClient.connect(app.url, app.token)
  const request = (type, body = {}) => c.request(type, body)
  const { sans } = parseSinglePgn(SAMPLE_GAME_PGN)
  const importGame = async (length, playerSide) => {
    const pgn = makeSimplePgn({ White: 'White', Black: 'Black', Result: '0-1' }, sans.slice(0, length), '0-1')
    const { game, duplicate } = await request('games.importPgn', { pgn, playerSide })
    assert.ok(!duplicate)
    return game.id
  }
  async function review(gameId, moments, calls) {
    const before = reviewForecasts.length
    const start = now()
    const r = await request('review.start', { gameId })
    const elapsed = now() - start
    assert.equal(r.moments.length, moments)
    assert.equal(reviewForecasts.length - before, calls)
    assert.equal((await request('review.get', { gameId })).review.moves.length, r.moves.length)
    return elapsed
  }
  const counters = () => [analyses, reviewForecasts.length, app.coach.briefs.length, loads, remote]
  async function offer(gameId, name, ply, expected) {
    const before = counters()
    const oldCalls = attempts.length
    const oldForecasts = forecasts.length
    const cpu = process.cpuUsage()
    const start = now()
    const { turn } = await request('practice.next')
    times[name] = now() - start
    const cost = process.cpuUsage(cpu)
    times[name + 'ProcessCpu'] = (cost.user + cost.system) / 1000
    assert.equal(turn.gameId, gameId)
    assert.equal(turn.ply, ply)
    assert.equal(turn.followUpOf, null)
    assert.deepEqual(attempts.slice(oldCalls), expected)
    const durations = forecasts.slice(oldForecasts)
    assert.equal(durations.length, expected.length === 1 ? 0 : 4)
    if (durations.length) {
      times[name + 'Maia'] = sum(durations)
      if (name === 'firstWarmOffer') {
        durations.forEach((ms, i) => { times['firstWarmCall' + (i + 1)] = ms })
      }
    }
    const previous = attempts.length
    const reload = now()
    const again = await request('practice.next')
    times.reopen.push(now() - reload)
    assert.deepEqual(again.turn, turn)
    assert.equal(attempts.length, previous)
    assert.deepEqual(counters(), before)
    assert.equal(db.prepare('SELECT count(*) AS n FROM practice_offers').get().n, 1)
    assert.equal(db.prepare('SELECT count(*) AS n FROM practice_turns').get().n, 0)
    await request('games.delete', { gameId })
  }

  try {
    assert.equal((await request('profile.get')).levelFromGames, false)
    assert.equal((await request('profile.get')).rating, null)
    const settings = await request('settings.get')
    assert.equal(settings.reviewOverview, true)
    assert.equal(settings.thinkDeeper, true)
    if (trial === 'seed') {
      // A new Review with no key moments leaves a cold model unloaded.
      const short = await importGame(19, 'white')
      await review(short, 0, 0)
      await offer(short, 'control', 15, [15])
      assert.equal(loads, 0)
      const full = await importGame(48, 'white')
      await review(full, 4, 4)
      assert.equal(loads, 1)
      return { noMomentColdControl: true, savedReviewMoments: 4 }
    }
    const saved = (await request('games.list', { limit: 1 })).games[0]
    assert.equal(saved.hasReview, true)
    assert.equal((await request('review.get', { gameId: saved.id })).review.moments.length, 4)
    await review(saved.id, 4, 0)
    await offer(saved.id, 'coldOffer', 15, [15])
    assert.equal(loads, 0)
    // Reimport the same fixture in this disposable database for a new Review.
    const first = await importGame(48, 'white')
    times.firstNewReview = await review(first, 4, 4)
    assert.equal(loads, 1)
    times.firstReviewForecast = reviewForecasts[0]
    await offer(first, 'firstWarmOffer', 23, [15, 25, 23, 39])
    times.sameGameWarmMinusCold = times.firstWarmOffer - times.coldOffer
    const second = await importGame(47, 'black')
    times.secondNewReview = await review(second, 1, 1)
    times.nextReviewForecast = reviewForecasts[4]
    await offer(second, 'secondWarmOffer', 14, [12, 14, 18, 24])
    const short = await importGame(19, 'white')
    await review(short, 0, 0)
    await offer(short, 'noMomentWarmOffer', 19, [15, 11, 9, 19])
    assert.equal(loads, 1)
    assert.equal(remote, 0)
    assert.equal(forecasts.length, 12)
    assert.equal(attempts.length, 13)
    assert.equal(times.reopen.length, 4)
    assert.deepEqual(await request('settings.get'), settings)
    return times
  } finally {
    await c.close()
    await app.stop()
  }
}

if (trial === undefined) runAll()
else {
  const result = await measure()
  // Stockfish keeps its shared WebAssembly workers alive.
  process.stdout.write(JSON.stringify(result), () => process.exit(0))
}
