import fs from 'node:fs'
import {between,compareBranches,fenOf,load,makeUci,parseUci,play} from './core.mjs'
import {openEngine} from './engine.mjs'
const lines = JSON.parse(fs.readFileSync(new URL(process.argv[2]||'./lines.json',import.meta.url)))
const sf = await openEngine()
const result = []
try {
  for(const budget of [1024,4096]) {
    for (const item of lines) {
      const {id,fen,observed,candidate,alternative} = item
      const prior = parseUci(observed), c = parseUci(candidate)
      const parent = load(fen)
      const pair = compareBranches(parent,prior,c,false)
      const alt = pair.alternatives.find(a=>makeUci(a.m)===alternative)
      if (!alt?.outcomes.includes('line')) throw Error('Missing pair '+id)
      const sides = {}
      for (const [m,v] of [[prior,pair.seen],[alt.m,alt.variant]]) {
        const exposed = !!v.captures.length
        const before = play(parent,m)
        const optimum = await sf.score(fenOf(before),budget)
        const reply = await sf.score(fenOf(v.q),budget)
        const capturedBy = v.captures.filter(n=>
          n.from!==prior.to && n.from!==alt.m.to &&
          ['bishop','rook','queen'].includes(v.q.board.getRole(n.from)) &&
          between(n.from,n.to).has(m===prior ? alt.m.to : prior.to)).map(makeUci)
        const cp = s=>s.unit==='mate' ? (s.value>0 ? 10000 : -10000) : s.value
        // A best move can have an apparent loss from different horizon depths.
        // Give the exact chosen best move zero, otherwise use the two positions' scores.
        const loss = optimum.best===candidate ? 0 : Math.max(0,cp(optimum)+cp(reply))
        sides[exposed?'exposed':'covered'] = {prior:makeUci(m), optimum, reply, loss, capturedBy}
      }
      const {exposed:e, covered:c0} = sides
      const picksCapture = e.capturedBy.includes(e.reply.best)
      const pass = c0.loss<=50 && e.loss>=150 && picksCapture
      result.push({id,budget,...sides,picksCapture,pass})
    }
    const runs = result.filter(r=>r.budget===budget)
    console.error(JSON.stringify({budget,n:runs.length,
      altOrObservedIsTempting:runs.filter(r=>r.covered.loss<=50).length,
      exposedCost:runs.filter(r=>r.exposed.loss>=150).length,
      picksCapture:runs.filter(r=>r.picksCapture).length,
      pass:runs.filter(r=>r.pass).length,
      mismatch:runs.filter(r=>[r.covered,r.exposed].some(s=>!s.optimum.exactPV || !s.reply.exactPV)).length,
      anyMate:runs.filter(r=>[r.covered,r.exposed].some(s=>s.optimum.unit==='mate'||s.reply.unit==='mate')).length
    }))
  }
  const both = result.filter(r=>r.pass && r.budget===4096 && result.find(x=>x.id===r.id && x.budget===1024).pass)
  console.error('both',both.length)
  console.log(JSON.stringify(result))
} finally { sf.close() }
