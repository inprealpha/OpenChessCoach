// Standard Node only. Replay the two archived string matchers with no provider.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {simple, conservative} from './rules.mjs'

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8')
const json = name => JSON.parse(read(name + '.json'))

for (const line of read('menu-frozen.sha256').trim().split('\n')) {
  const [expected, file] = line.split(/\s+/)
  assert.equal(createHash('sha256').update(read(file)).digest('hex'), expected, file)
}

function replay(questions, evidence) {
  assert.equal(questions.length, evidence.length)
  return questions.map(([q, intended], index) => {
    const result = {q, intended, rule: simple(q), conservative: conservative(q)}
    for (const [key, value] of Object.entries(result)) {
      assert.equal(evidence[index][key], value, q)
    }
    return result
  })
}

const menu = json('menu')
const stress = json('stress')
const favorable = replay(json('questions'), menu.examples)
const hard = replay(json('adversarial'), stress.data)
for (const key of ['rule', 'conservative']) {
  const counts = rows => {
    const items = rows.filter(x => x.intended !== 'clarify')
    const exact = items.filter(x => x[key] === x.intended).length
    const abstain = items.filter(x => x[key] === 'clarify').length
    const controls = rows.filter(x => x.intended === 'clarify')
    const rejected = controls.filter(x => x[key] === 'clarify').length
    return [items.length, exact, items.length-exact-abstain, abstain, controls.length, rejected]
  }
  const m = menu.summary[key === 'rule' ? 'prioritizedRules' : 'oneMatchRules']
  assert.deepEqual(counts(favorable), [
    m.taskItems, m.matched, m.wrong, m.clarified, m.unsupported, m.unsupportedAbstentions
  ])
  const s = stress[key === 'rule' ? 'simple' : 'conservative']
  assert.deepEqual(counts(hard), [
    s.n, s.correct, s.wrong, s.abstained, s.unsupported, s.unsupported-s.falseAccepts
  ])
  const correct = i => hard[i][key] === hard[i].intended
  const pairs = Array.from({length: 9}, (_, i) => correct(2*i) && correct(2*i+1))
  assert.equal(pairs.filter(Boolean).length, s.pairsBothRight)
}
console.log('Verified both frozen files and two keyword rules on 32 initial and 26 adversarial questions.')
