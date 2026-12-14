import assert from 'node:assert/strict'
import fs from 'node:fs'
import {Chess,san,load,fenOf,fromSan,makeUci,moves,play,advance,checkers,parseUci,compareBranches,asSan} from './core.mjs'
import {openEngine} from './engine.mjs'
import {composition,escapePair,forkPair,game,main,proofInTwo,puzzlePair,reach} from './plans.mjs'
import {probes,challenge} from './fresh.mjs'
import {Lesson,demo} from './lesson.mjs'

const corpus=JSON.parse(fs.readFileSync(new URL('./corpus.json',import.meta.url)))
// Identify a matching demonstration by position and continuation, without a source row number.
const demonstration=corpus['2025-01'].find(line=>{
  if(!line.endsWith(' '+main))return false
  const prefix=line.slice(0,-main.length).trim()
  return fenOf(fromSan(prefix))===fenOf(game(''))
})
assert.ok(demonstration)
assert.equal(fenOf(fromSan(demonstration)),fenOf(game(main)))
assert.equal(fenOf(fromSan(reach)),composition)
assert.equal(forkPair().length,1)
assert.equal(forkPair()[0].prior,'c3b5')
assert.deepEqual(forkPair()[0].moves,[['f1a6'],[]])
assert.equal(fenOf(game('Nh5 Nd5 Na6 Nxc7+')),fenOf(game('Nh5 Nb5 Na6 Nxc7+')))
assert.deepEqual(escapePair(),[{prior:'f6d7',replies:['e8d8','e8f8']}])
const forced=proofInTwo(game('Nh5 Nd5 Na6 Bxa6 bxa6'))
assert.deepEqual(forced,[{move:'d5c7',replies:[{reply:'e8f8',finish:['d1d8']}]}])
const puzzle=puzzlePair()
assert.equal(puzzle.legal,18)
assert.equal(puzzle.matched.length,9)
assert.equal(puzzle.matched[0],'a4a3')
assert(!puzzle.matched.includes('a4a2'))
assert.deepEqual(puzzle.winning,[{move:'d6d4',replies:[{reply:'f5f4',finish:['d4d7']}]}])
assert.deepEqual(challenge('108',true).answers,['Kd7','Qxd6'])
assert.deepEqual(challenge('173',true).answers,['Kxf7'])
assert.deepEqual(challenge('247',true).answers,['Ka3'])
for(const p of probes) assert(challenge(p.id,false).mate)

const tutor = new Lesson()
assert.equal(tutor.prepare().kind,'off')
assert.equal(tutor.save(),undefined)
tutor.permit()
tutor.add({id:'a',by:'coach',intent:'saw-capture'})
assert.equal(tutor.prepare().kind,'ask')
tutor.add({id:'b',by:'student',intent:'fork'})
const old=tutor.prepare()
assert.equal(old.kind,'move-order')
tutor.add({id:'c',by:'student',intent:'saw-capture'})
assert.equal(tutor.show(old),undefined)
assert.equal(tutor.brief().report,'conflict')
assert.equal(tutor.prepare().kind,'ask')
tutor.add({id:'d',by:'student',intent:'saw-capture',replaces:['b','c']})
assert.equal(tutor.prepare().kind,'finish')
tutor.add({id:'e',by:'student',intent:'d8',replaces:['d']})
assert.equal(tutor.prepare().kind,'escape')
assert.throws(()=>tutor.add({id:'f',by:'coach',intent:'clock',replaces:['e']}))
assert.throws(()=>tutor.add({id:'g',by:'student',intent:'clock',replaces:['absent']}))
const current = tutor.prepare()
const restored = new Lesson(tutor.save())
assert.equal(restored.show(current),current.prompt)
assert.equal(restored.show({...current,prompt:'untrusted revision'}),current.prompt)
restored.add({id:'h',by:'student',intent:'clock',replaces:['e']})
assert.equal(restored.prepare().kind,'brief')
assert.equal(restored.attempt({day:2,id:'108',real:true}).status,'skipped')
assert.equal(restored.state.attempts.length,0)
assert.equal(restored.attempt({day:2,id:'108',real:true,answer:'Qxd6',hint:true}).firstIndependent,false)
assert.equal(restored.attempt({day:5,id:'108',real:false,answer:'mate'}).firstIndependent,false)
const prior=restored.prepare()
restored.forget()
assert.equal(restored.save(),undefined)
assert.equal(restored.show(prior),undefined)
assert.deepEqual(restored.state.attempts,[])
assert.equal(JSON.parse(demo().saved).attempts.filter(a=>a.firstIndependent).length,2)
console.log('Routing and consent checks passed. Synthetic attempts remain separate from actual chess evidence.')

// A separate chess implementation checks full legal move sets and checking pieces.
// Chessops expresses standard castling using the rook square. Stockfish uses c or g.
function uci(p,m) {
  if (p.board.getColor(m.to)===p.turn) return makeUci({from:m.from,to:m.from+(m.from<m.to?2:-2)})
  return makeUci(m)
}
const sf=await openEngine()
let checked=0
const positions=new Set()
async function cross(p) {
  positions.add(fenOf(p))
  const result=await sf.inspect('fen '+fenOf(p))
  assert.deepEqual(result.legal,moves(p).map(m=>uci(p,m)).sort(),fenOf(p))
  assert.deepEqual(result.checking,checkers(p),fenOf(p))
  checked++
}
try {
  for (const proof of [reach,demonstration]) {
    let p=Chess.default()
    const steps=[]
    for (const word of proof.split(' ')) {
      const m=san.parseSan(p,word)
      steps.push(uci(p,m))
      p=play(p,m)
    }
    const check=await sf.inspect('startpos moves '+steps.join(' '))
    assert.equal(check.fen,fenOf(p))
  }
  const root=load(composition)
  await cross(root)
  // Inspect every legal prior branch, including the tempting but non-forced ...Ra2 line.
  for (const m of moves(root)) {
    let q=play(root,m)
    await cross(q)
    for (const step of ['d3e2','e1f3','e2f3']) {
      if (!q.isLegal(parseUci(step))) break
      q=play(q,step)
      await cross(q)
    }
  }
  let q=root
  for(const step of ['a4a1','d6d4','f5f4','d4d7']) {
    q=play(q,step)
    await cross(q)
  }
  for (const row of fs.readFileSync(new URL('./deeper.jsonl',import.meta.url),'utf8').trim().split('\n').map(JSON.parse)) {
    const position=game(row.history)
    assert.equal(fenOf(position),row.fen)
    assert.equal(moves(position).length,row.count)
    if (row.best) assert.equal(asSan(position,[row.best])[0],row.pv[0])
    await cross(position)
  }
  for (const p of probes) {
    const parent=load(p.fen)
    await cross(parent)
    for (const move of [p.observed,p.alternative]) {
      await cross(play(parent,move))
      await cross(advance(parent,[move,p.candidate]))
    }
  }
  // Verify all 96 source-game pairs and the 90 reserved pairs, before and after the target move.
  for (const file of ['lines.json','transfer.json']) {
    const data=JSON.parse(fs.readFileSync(new URL(file,import.meta.url)))
    for (const row of data) {
      const parent=load(row.fen)
      const pair=compareBranches(parent,parseUci(row.observed),parseUci(row.candidate),false)
      assert(pair.alternatives.find(a=>makeUci(a.m)===row.alternative)?.outcomes.includes('line'))
      await cross(parent)
      for (const move of [row.observed,row.alternative]) {
        await cross(play(parent,move))
        await cross(advance(parent,[move,row.candidate]))
      }
    }
  }
  console.log(checked+' comparisons on '+positions.size+' distinct FENs against independent Stockfish perft and checker lists.')
} finally {sf.close()}
