import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { gzipSync } from 'node:zlib'

const values = parseArgs({
  options: {
    workers: { type: 'string', default: '4' },
    part: { type: 'string', default: '1/1' },
    out: { type: 'string', default: 'results' },
    smoke: { type: 'boolean', default: false },
  },
}).values
const workers = Number(values.workers)
const [part, total] = values.part.split('/').map(Number)
assert.ok(Number.isInteger(workers) && workers >= 1 && workers <= 8, 'Use one to eight workers')
assert.ok(
  /^\d+\/\d+$/.test(values.part) && 1 <= part && part <= total && total <= 16,
  'Use --part 1/1 or one part of up to 16',
)
const base = fileURLToPath(new URL('.', import.meta.url))
const path = (name) => resolve(base, name)
const digest = (data) => createHash('sha256').update(data).digest('hex')
const kind = values.smoke ? 'smoke' : 'clocked'
const infile = path(values.smoke ? 'smoke.json' : 'input.json')
const input = readFileSync(infile)
const payload = JSON.parse(input)
const n = payload.games.length
assert.equal(n, values.smoke ? 2 : 1280)
const pin = {
  input: digest(input),
  code: Object.fromEntries(
    ['worker.mjs', 'native.mjs', 'queue.mjs', 'PROTOCOL.md', 'run.sh', 'report.py', 'sample.py', 'frames.json', 'clocks.json', 'fetch.py'].map((f) => [
      f,
      digest(readFileSync(path(f))),
    ]),
  ),
  repo: '992c0481cd344c590e56a1692b4985f7225dc946',
  maia: '10ab0eeee51592dcf1593ccac0a8bd2d64d516e0191d384370ee74d129b472e9',
  engine: '38faa5883b03652f847a87ed168b1bfee81b361db9584dae59a51cb91e69d9d6',
}
assert.equal(
  pin.input,
  values.smoke
    ? '346b71b615e20c9b88dca7fbc48da619a7e9b438a48301c38c8b1821365e0821'
    : 'd97eb2f1e9f6501ae6494a1e86fe465c25b0e8e25455c9cf85d3b7fabc1160e0',
)
const stamp = digest(JSON.stringify(pin))
const root = resolve(values.out)
const dir = resolve(root, 'checkpoints', kind + '-' + stamp.slice(0, 16))
mkdirSync(dir, { recursive: true })
const ids = Array.from({ length: n }, (_, i) => i).filter((i) => i % total === part - 1)
const checkpoint = (id) => resolve(dir, id + '.json')
function read(id) {
  const record = JSON.parse(readFileSync(checkpoint(id)))
  assert.ok(record.index === id && record.stamp === stamp && record.band === payload.games[id].band)
  assert.ok(record.roots >= record.n && record.offers.length === Math.min(4, record.n))
  for (const ply of Object.values(record.picks)) {
    assert.ok(record.n === 0 ? ply === null : record.labels[ply]?.grade)
  }
  return record
}

function pending() {
  const done = new Set(readdirSync(dir))
  return ids.filter((id) => !done.has(id + '.json'))
}
const children = new Set()
let closed = false
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    closed = true
    for (const c of children) c.kill('SIGTERM')
  })
}
const started = Date.now()
function progress() {
  console.log(
    kind,
    'part',
    values.part,
    'completed',
    ids.length - pending().length,
    'of',
    ids.length,
    'elapsed',
    Math.round((Date.now() - started) / 1000),
    's',
  )
}
progress()
const timer = setInterval(progress, 60000)
timer.unref()
async function execute(batch) {
  const { OCC_REPO: repo, OCC_MAIA: model, OCC_ENGINE: sf } = process.env
  const args = [path('worker.mjs'), repo, model, sf, infile, dir, stamp, batch.join(',')]
  const child = spawn(process.execPath, args, { stdio: 'inherit' })
  children.add(child)
  await new Promise((resolve) => {
    child.once('error', resolve)
    child.once('exit', resolve)
  })
  children.delete(child)
}
for (let pass = 0; pass < 3 && !closed; pass++) {
  const remaining = pending()
  if (!remaining.length) break
  const bins = Array.from({ length: Math.min(workers, remaining.length) }, () => ({ load: 0, ids: [] }))
  const est = (i) => Math.min(160, payload.games[i].moves.split(' ').length)
  for (const id of remaining.sort((a, b) => est(b) - est(a))) {
    const bin = bins.sort((a, b) => a.load - b.load)[0]
    bin.ids.push(id)
    bin.load += est(id)
  }
  await Promise.all(bins.map((bin) => execute(bin.ids)))
  progress()
}
assert.ok(!closed && !pending().length, 'Incomplete. Resume with the same output path.')
const records = ids.map(read)
const packet = { kind, pin, stamp, node: process.version, part, total, records }
const name = resolve(root, kind + '-' + part + '-of-' + total + '.json.gz')
const compressed = gzipSync(JSON.stringify(packet), { level: 9 })
writeFileSync(name + '.part', compressed)
renameSync(name + '.part', name)
console.log('Complete', name, 'SHA256', digest(compressed))
