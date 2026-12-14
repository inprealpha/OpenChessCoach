// Run only against publicly sourced positions. The bundled forecasts suffice for the evaluation.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const ort = await import(process.env.ORT_ENTRY ?? 'onnxruntime-web')
const model = readFileSync(process.argv[2])
const hash = createHash('sha256').update(model).digest('hex')
if (hash !== '10ab0eeee51592dcf1593ccac0a8bd2d64d516e0191d384370ee74d129b472e9') {
  throw new Error('The model hash does not match this experiment')
}
ort.env.wasm.numThreads = 1
const evaluator = await ort.InferenceSession.create(new Uint8Array(model))
const rating = new ort.Tensor('int64', BigInt64Array.of(1800n), [1])
const responses = []
const twins = []
const start = performance.now()
for (const item of JSON.parse(readFileSync('vectors.json', 'utf8'))) {
  const data = new Float32Array(64 * 97)
  for (const i of item.tokens) data[i] = 1
  const output = await evaluator.run({
    tokens: new ort.Tensor('float32', data, [1, 64, 97]),
    self_elos: rating, oppo_elos: rating
  })
  const logits = output.logits_move.data
  const anchor = Math.max(...item.legal.map(i => logits[i]))
  const mass = indices => indices.reduce((acc, i) => acc + Math.exp(logits[i] - anchor), 0)
  const p = Number((mass(item.targets) / mass(item.legal)).toFixed(8))
  if (item.meta.twin) {
    twins.push({ ...item.meta, p })
  } else {
    responses.push({ ...item.meta, p, y: item.y })
  }
  if ((responses.length % 500) === 0) console.log(responses.length, 'evaluated')
}
await evaluator.release()
console.log(responses.length, 'inferences and twin pair', twins, 'seconds', (performance.now() - start) / 1000)
writeFileSync('forecasts.json',JSON.stringify({model:hash,rating:1800,twins,responses})+'\n')
