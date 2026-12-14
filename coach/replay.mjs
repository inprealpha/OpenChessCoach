// Node 24. Supply dependency-installed checkouts, see METHODS.md.
// No model or engine process. Refuse missing analyses instead of searching.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const [oldPath, testPath, fixPath] = process.argv.slice(2)
if (!oldPath || !testPath) throw Error('Usage: node replay.mjs BASE REVISION [FIX]')
const rows = name => readFileSync(new URL('./data/'+name+'.jsonl', import.meta.url), 'utf8')
  .trim().split('\n').map(JSON.parse)
const index = (data, key) => new Map(data.map(x => [key(x),x]))
const questions = index(rows('questions'), x => x.id)
const replies = index(rows('replies'), x => x.id+x.arm)
const jobs = rows('work').filter(w => /^R[34]/.test(w.id))
const cache = rows('engine').map((r,i) => ({
  key: r.fen+'|'+r.pv, number:i+1,
  data:{fen:r.fen, depth:14, lines:r.lines.map(([depth, score, pv]) => ({depth, score, pv:pv.split(' ')}))}
}))
const stored = index(cache, r => r.key)
assert.equal(stored.size, cache.length)
const bytes = x => Buffer.byteLength(typeof x === 'string' ? x : JSON.stringify(x))
const digest = x => createHash('sha256').update(JSON.stringify(x)).digest('hex')

async function app(dir) {
  const paths = ['shared/src/chess', 'shared/src/coach/brief', 'shared/src/coach/engine-tool',
    'shared/src/coach/explain', 'shared/src/coach/guard', 'backend/src/coach/engine-tool',
    'backend/src/engine/service', 'backend/src/coach/prompts']
  return Object.assign({}, ...await Promise.all(paths.map(p =>
    import(pathToFileURL(resolve(dir,'packages',p+'.ts')).href))))
}
const base = await app(oldPath)
const revision = await app(testPath)
const fix = fixPath ? await app(fixPath) : null

function service(api, keys) {
  return new api.EngineService(async () => ({
    analyse: async (fen, options) => {
      assert.equal(options.depth, 14)
      const saved = stored.get(fen+'|'+options.multiPv)
      assert(saved, 'missing cached search')
      keys.push(saved.number)
      return saved.data
    }
  }), {depth:14, multiPv:5})
}

// The two experimental views were computed after the selected move and at
// the endpoint of question.line, before an optional question.move.
function view(arm, fen, last) {
  if (!['counts','list'].includes(arm)) return undefined
  const end = base.outcomeOf(fen)
  const moves = end ? [] : base.legalMoves(fen).map(u => base.readLine(fen,[u])[0])
  const v = {side:base.turnOf(fen), inCheck:base.isCheck(fen), legal:moves.length}
  if (end) return {...v, end}
  const kings = moves.filter(m => m.role==='king')
  if (last) {
    v.after = last.san
    v.landed = last.uci.slice(2,4)
    v.take = moves.filter(m => m.capturedAt===v.landed).length
    v.kingTake = kings.filter(m => m.capturedAt===v.landed).length
  }
  v.kingMove = kings.length
  if (arm==='list') {
    v.byFrom = {}
    for (const sq of new Set(moves.map(m => m.from)))
      v.byFrom[sq] = moves.filter(m => m.from===sq).map(m => m.san).join(' ')
  }
  return v
}

async function packet(api, q, engine) {
  const ask = await engine.factsFor({job:'why',fen:q.fen,moveUci:q.move,
    question:q.question,recentMoves:[],playerSide:q.shownSide})
  return api.buildBrief({ask, profile:{level:q.level,notes:[],goals:[],weaknesses:[]}})
}
const guideBytes = api => bytes(api.SYSTEM_PROMPT+api.engineToolPrompt(3)+JSON.stringify(api.REPLY_SCHEMA))+43
const allFields = (value, key) => !value || typeof value!=='object' ? [] :
  [...(value[key] ? [value[key]] : []), ...Object.values(value).flatMap(item => allFields(item,key))]
const sizes = {full:0,repeated:0,subset:0}
const sameCalls = {base:0,counts:0,list:0}
let events = 0, stale = 0, dedup = 0, recolored = 0
for (const w of jobs) {
  const {id,arm} = w
  const q = questions.get(id)
  const api = arm==='revision' ? revision : base
  const initial = [], answers = [], moves = []
  const brief = await packet(api,q,service(api,initial))
  assert.deepEqual(initial, w.initial)
  const played = api.playUci(q.fen,q.move)
  const prompt = api.userPrompt({...brief,board:view(arm,played.fenAfter,played)})
  assert.equal(bytes(prompt), w.packet)
  // Recorded lengths of the research additions. Rebuild the application part locally.
  assert.equal(guideBytes(api)+({cue:243,counts:589,list:801}[arm] ?? 0),w.guide)
  let left = 3
  for (const c of w.calls) {
    events++
    const keys = []
    const tool = new api.EngineTool(service(api,keys),q.fen,{maxQuestions:left})
    const result = await tool.ask(c.query)
    assert.equal(!result.refused, c.ok)
    assert.deepEqual(keys,c.keys)
    const answer = result.refused ? result.text : JSON.parse(result.text)
    if (c.ok) {
      if (answer.questionsLeft !== c.left) {
        assert.deepEqual([id,arm,answer.questionsLeft,c.left],['R3-02','counts',0,1])
        stale++
        answer.questionsLeft = c.left  // recreate the logged value solely for the digest
      }
      left--
      const at = api.placeQuestion(q.fen,c.query)
      const board = view(arm,at.fen,at.last)
      if (board) answer.board = board
    } else assert.equal(answer,c.refusal)
    assert.equal(bytes(c.query)+bytes(answer),c.bytes)
    answers.push(answer)
    moves.push(...tool.moves)
  }
  assert.equal(digest([prompt,answers]), w.digest, id+' '+arm)
  const {text,moves:list,arrows,highlights,shownBrush} = replies.get(id+arm)
  const guarded = api.guardReply(brief,{text,moves:list,arrows,highlights,note:null},moves)
  assert.equal(guarded.text,text)
  assert.deepEqual(guarded.stripped,[])
  assert.deepEqual(guarded.highlights,highlights)
  assert.deepEqual(guarded.moves,[...new Set(list)])
  dedup += Number(guarded.moves.length!==list.length)
  assert.deepEqual(guarded.arrows,arrows.map(({uci,brush},i) =>
    ({from:uci.slice(0,2),to:uci.slice(2,4),brush:shownBrush?.[i] ?? brush})))
  recolored += Number(Boolean(shownBrush))
  if (arm==='list') {
    const seen = new Set()
    for (const board of [view(arm,played.fenAfter,played),...answers.map(a => a.board)]) {
      const byFrom = board?.byFrom
      if (!byFrom) continue
      const cost = bytes({byFrom})-1  // new member including its comma in JSON
      const key = JSON.stringify(byFrom)
      sizes.full += cost
      if (seen.has(key)) sizes.repeated += cost
      seen.add(key)
      const kingAndCaptures = {}
      for (const [origin, names] of Object.entries(byFrom)) {
        const kept = names.split(' ').filter(x => /^K|^O-|x/.test(x))
        if (kept.length) kingAndCaptures[origin] = kept.join(' ')
      }
      sizes.subset += bytes({kingAndCaptures})-1
    }
    // Test additional hypothetical structured moves, leaving the real answers intact.
    if (id==='R3-01' || id==='R3-14') {
      const first = id==='R3-01'
      const uci = first ? 'c3b5' : 'c6d4'
      const fen = first ? played.fenAfter : base.placeQuestion(q.fen,w.calls[1].query).fen
      const actual = base.playUci(fen,uci).san
      const offered = {text:'Board test',moves:[uci],arrows:[],highlights:[],note:null}
      const retained = base.guardReply(brief,offered,moves).moves.includes(uci)
      const named = moves.filter(m => m.uci===uci).map(m => base.playUci(m.fen,uci).san)
      assert.equal(retained,first)
      assert(!named.includes(actual))
      console.log('Hypothetical guard check',id,{uci,actual,retained,named})
    }
  }
  if (arm==='base' && id.startsWith('R3')) {
    // Price the same requests with different legal evidence, leaving all
    // search requests and the cached results fixed. Instructions are separate.
    for (const choice of ['base','counts','list']) {
      const prompt = api.userPrompt({...brief,board:view(choice,played.fenAfter,played)})
      let total = bytes(prompt)
      for (const [i,c] of w.calls.entries()) {
        let answer = answers[i]
        if (c.ok) {
          const at = base.placeQuestion(q.fen,c.query)
          answer = {...answer,board:view(choice,at.fen,at.last)}
        }
        total += bytes(c.query)+bytes(answer)
      }
      sameCalls[choice] += total
    }
  }
  const facts = [brief,...answers]
  if (id==='R3-09') {
    assert(!brief.move.result)
    assert.deepEqual([...new Set(allFields(facts,'result'))].sort(),
      ['Black wins a knight for a pawn (dxe4 Bxe4)','White gives up a knight for a pawn (Bd3 dxe4 Bxe4)'])
  }
  if (id==='R3-14') assert(!allFields(facts,'does').some(t => t.includes('e5')))
  if (id==='R4-13') assert(allFields(facts,'result').some(t => t.includes('a bishop for a pawn')))
  if (process.env.CASE===id) console.log(id,arm,JSON.stringify(facts,null,2))
}
assert.deepEqual(sizes,{full:9482,repeated:2192,subset:2676})
console.log('List bytes, list calls',sizes)
console.log('R3 matched packet and exchange bytes, base calls',sameCalls)
assert.deepEqual([jobs.length,events,stale,dedup,recolored],[96,244,1,4,2])
console.log('Matched 96 packets and 244 tool events. One stale counter, four deduplications, two color changes.')

// Optional matched replay. Use a persistent service and the plain app on both
// sides. Hold the logged questions fixed. No new answer is generated or scored.
if (fix) {
  const fixed = async (api,q,w) => {
    const keys = [], engine = service(api,keys)
    const brief = await packet(api,q,engine)
    const tool = new api.EngineTool(engine,q.fen,{maxQuestions:3})
    const events = [], results = [], initial = keys.slice(), effects = []
    let size = guideBytes(api)+bytes(api.userPrompt(brief))
    for (const c of w.calls) {
      const k = keys.length, m = tool.moves.length
      const a = await tool.ask(c.query)
      size += bytes(c.query)+bytes(a.text)
      const data = a.refused ? a.text : JSON.parse(a.text)
      results.push(allFields(data,'result'))
      effects.push(allFields(data,'does'))
      const ranks = JSON.stringify(data,(key,val) =>
        ['does','result','legal','over','questionsLeft'].includes(key) ? undefined : val)
      events.push({accepted:!a.refused,keys:keys.slice(k),moves:tool.moves.slice(m),ranks})
    }
    return {events,size,brief,results,effects,initial,searches:keys.length}
  }
  for (const round of ['R3','R4']) {
    let total = 0, changed = 0, resultsChanged = 0, beforeBytes = 0, afterBytes = 0, pre = 0, post = 0
    for (const w of jobs.filter(w => w.id.startsWith(round))) {
      const q = questions.get(w.id)
      const before = await fixed(base,q,w), after = await fixed(fix,q,w)
      pre += before.searches
      post += after.searches
      beforeBytes += before.size
      afterBytes += after.size
      if (JSON.stringify(before.initial)!==JSON.stringify(after.initial)) {
        console.log('Changed initial search keys',w.id,w.arm,before.initial,after.initial)
      }
      if (q.id==='R4-01') {
        console.log(q.id,w.arm,'guard wording',after.effects.flat().filter(s => s.includes('guards f2')))
      }
      for (const [i,row] of before.events.entries()) {
        total++
        if (row.accepted!==after.events[i].accepted) {
          console.log('Changed acceptance',w.id,w.arm,w.calls[i].query)
          changed++
        } else {
          assert.deepEqual(row,after.events[i])
          if (JSON.stringify(before.results[i])!==JSON.stringify(after.results[i])) {
            console.log('Changed tool result',w.id,w.arm,before.results[i],after.results[i])
            resultsChanged++
          }
        }
      }
      if(q.id==='R4-13') console.log(q.id, w.arm, 'corrected material',after.brief.move.result)
    }
    console.log(round, {total,changed,resultsChanged,pre,post,beforeBytes,afterBytes})
  }
}
