// Hold the 144 boards, submissions and recorded searches fixed.
// Run inside a private reconstruction. No engine, sampling or solver retries.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {isDeepStrictEqual} from 'node:util'
import {chess, load, counterplay, grader, search} from './project.mjs'
import {recorded} from './recorded.mjs'

const mode = process.argv[2]
assert(['original', 'checkpoint', 'report'].includes(mode), 'Choose original, checkpoint or report')
const {counterplayFeedback, checkedCounterplayFeedback} = await load('counterplay-feedback')
const read = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8').trim()
const rows = file => read(file).split('\n').map(line => JSON.parse(line))
const base = rows('cases.jsonl'), alternatives = rows('alternatives.jsonl'), examples = rows('examples.jsonl')
assert.deepEqual([base.length, alternatives.length, examples.length], [144, 88, 12])
const engine = recorded(), cards = new Map(), policies = ['rules','blind','aware']
const total = {cards:{}, safety:{}, solvers:{}, captions:{}}
function count(table, key, increment=1) { table[key] = (table[key] ?? 0) + increment }

// Check that every lost approval points to the stricter grade, including
// conflicting unrestricted and restricted estimates for the same move.
async function explain(c, setup, move, session, reason) {
  const at = counterplay.attempt(c,setup).first
  const lookup = session.search()
  const best = await lookup(at,search.CHECK_NODES)
  const forced = await lookup(at,search.CHECK_NODES,move)
  const {grade} = grader.gradeMove({best:best.score,played:forced.score,isTopMove:false,givesMate:false})
  assert(best.cp - forced.cp <= 90)
  assert.equal(grade,'Inaccuracy')
  assert.equal(reason, best.uci===move ? 'unclear' : 'still-costly')
}

for (const row of base) {
  const moves = row.history.split(' ').filter(Boolean)
  const [keep, stop, plan, reply, repair] = row.line.split(' ')
  const c = {startFen:chess.INITIAL_FEN, moves, fen:row.fen, ply:moves.length+2,
    side:chess.otherSide(chess.turnOf(row.fen)), played:row.actualMistake?stop:keep, keep, stop, plan, reply, repair}
  assert.equal(search.replay(c.startFen,moves)?.fen, c.fen)
  cards.set(row.n, c)
  const source = counterplay.counterplaySession(engine.analyse)
  const checks = [
    ['proof',await counterplay.checkCounterplay(c,stop,reply,source),'accepted'],
    ['repair',await counterplay.checkRepair(c,stop,repair,source),'accepted'],
    ['proposal after danger',await counterplay.checkRepair(c,stop,plan,source),'rejected'],
    ['proposal after safe move',await counterplay.checkRepair(c,keep,plan,source),'accepted'],
  ]
  for (const [name,value] of checks) count(total.cards,name+' '+value.status)
  const retained = checks.every(([,result,expected]) => result.status===expected)
  if (retained) count(total.cards,'all four hold')
  if (checks[1][1].status!=='accepted') await explain(c,stop,repair,source,checks[1][1].reason)
  if (checks[3][1].status!=='accepted') await explain(c,keep,plan,source,checks[3][1].reason)
  const other = await counterplay.checkRepair(c,keep,repair,source)
  count(total.safety,row.sameRepair+' to '+other.reason)
  if (row.sameRepair==='repair' && other.reason!=='repair') await explain(c,keep,repair,source,other.reason)

  const passed = {}
  for (const policy of policies) {
    const expected = row[policy], [q,r,y] = expected.moves
    const proof = q ? await counterplay.checkCounterplay(c,q,r,source) : {reason:'no proposal'}
    const fix = proof.status==='accepted' ? await counterplay.checkRepair(c,q,y,source) : undefined
    passed[policy] = fix?.status==='accepted'
    if (expected.full && !passed[policy]) {
      const stage = fix ? 'repair' : 'proof'
      count(total.solvers, policy+' lost at '+stage)
      if (fix) await explain(c,q,y,source,fix.reason)
      else {
        // A proof also requires the leading repair to survive a forced search.
        const at = counterplay.attempt(c,q).first
        const top = await source.search()(at,search.CHECK_NODES)
        await explain(c,q,top.uci,source,proof.reason)
      }
    }
    if (!expected.full && passed[policy]) count(total.solvers,policy+' gained')
  }
  for (const [name,include] of [['all',true],['retained',retained]]) {
    if (!include) continue
    for (const policy of policies) {
      count(total.solvers,name+' '+policy+' archived',+row[policy].full)
      count(total.solvers,name+' '+policy+' replayed',+passed[policy])
    }
    count(total.solvers,name+' visible alone',+(passed.aware && !passed.blind))
    count(total.solvers,name+' hidden alone',+(passed.blind && !passed.aware))
  }
}

// Compare caption wording on the original fixed submissions in isolation.
// Coverage here does not count which submissions the new grader would admit.
for (const [group,sample] of [['stored',base],['alternative',alternatives],['example',examples]]) {
  const table = total.captions[group] = {}
  for (const row of sample) {
    const c = row.name ? counterplay.counterplayExample(row.name) : cards.get(row.n)
    const {q=c.stop,r=c.reply,y=c.repair} = row
    let calls = 0
    const source = counterplay.counterplaySession((fen,opts) => {calls++; return engine.analyse(fen,opts)})
    const basic = counterplayFeedback(c,q,r,y)
    const checked = await checkedCounterplayFeedback(c,q,r,y,source)
    count(table,'total')
    count(table,'immediate',+!!basic)
    count(table,'captioned',+!!checked)
    count(table,'extra searches',calls)
    if (basic) assert.deepEqual(checked,basic)
    if (calls!==row.extraRoots) count(table,'changed search count')
    if (checked?.caption!==row.feedback.text) {
      if (checked && row.feedback.text) count(table,'reworded')
      else if (checked) count(table,'added')
      else count(table,'withheld')
    }
    if (checked && row.feedback.text && !isDeepStrictEqual(checked.continuation,row.feedback.sequence)) {
      count(table,'changed continuation')
    }
  }
}
console.log(JSON.stringify(total,null,2))
engine.close()
if (mode!=='report') {
  assert.deepEqual(total,JSON.parse(read('comparison.json'))[mode])
  console.log('Matched the '+mode+' comparison.')
}
