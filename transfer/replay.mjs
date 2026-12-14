// Node 24. Start in the repository root or set OPEN_CHESS_COACH to its path.
// node /path/to/replay.mjs [--engine] [--case=10]
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {chess,root,load,search,counterplay} from './project.mjs'
import {propose,branch,rulesOnly} from './solver.mjs'
import {contrast} from './feedback.mjs'
const options=process.argv.slice(2)
const study=options.includes('--study')
const withEngine=study||options.includes('--engine')
const useRecorded=options.includes('--recorded')
assert.ok(!(useRecorded&&withEngine),'Use a live engine or recorded searches separately')
const selected=options.find(s=>s.startsWith('--case='))?.slice(7)
const data=fs.readFileSync(new URL('./cases.jsonl',import.meta.url),'utf8').trim().split('\n').map(row=>JSON.parse(row))
const alternatives=fs.readFileSync(new URL('./alternatives.jsonl',import.meta.url),'utf8').trim().split('\n').map(row=>JSON.parse(row))
const cases=data.filter(x=>!selected||String(x.n)===selected)
assert.ok(cases.length,'Unknown case')
async function launch(){
  const {UciEngine}=await load('uci-engine')
  const child=spawn(process.execPath,[path.join(root,'node_modules/stockfish/bin/stockfish-18-lite-single.js')],{stdio:['pipe','pipe','inherit']})
  const lines=createInterface({input:child.stdout})
  const e=new UciEngine({
    send:cmd=>child.stdin.write(cmd+'\n'),listen:fn=>lines.on('line',fn),
    close:()=>child.stdin.end('quit\n'),onError:fn=>child.on('error',fn)
  },{threads:1,deterministic:true,startTimeoutMs:90000})
  return {analyse:e.analyse.bind(e),close:()=>e.dispose()}
}
function submitted(attempt){
  return attempt?[attempt.q,attempt.r,attempt.y]:[]
}
async function checkSolver(expected,attempt,c,source){
  assert.deepEqual(expected.moves,submitted(attempt))
  if(!attempt||!source)return
  const {q,r,y}=attempt
  const proof=await counterplay.checkCounterplay(c,q,r,source)
  assert.equal(proof.reason,expected.reason)
  const full=proof.status==='accepted'&&(await counterplay.checkRepair(c,q,y,source)).status==='accepted'
  assert.equal(full,expected.full)
}
async function run(engine){
  for(const row of cases){
    const startFen=chess.INITIAL_FEN
    const moves=row.history.split(' ').filter(Boolean)
    const before=search.replay(startFen,moves)
    assert.equal(before.fen,row.fen)
    const [keep,stop,plan,reply,repair]=row.line.split(' ')
    const c={startFen,moves,fen:row.fen,side:chess.otherSide(chess.turnOf(row.fen)),ply:moves.length+2,
      played:row.actualMistake?stop:keep,keep,stop,plan,reply,repair}
    const source=engine?counterplay.counterplaySession(engine.analyse):undefined
    const list=row.shortlist.map(s=>({pv:s.split(' ')}))
    if(engine){
      const out=await engine.analyse(c.fen,{multiPv:5,nodes:24000,reproducible:true,clearHash:true})
      assert.deepEqual(out.lines.map(l=>l.pv.slice(0,2).join(' ')),row.shortlist)
      assert.equal((await counterplay.checkCounterplay(c,stop,reply,source)).status,'accepted')
      assert.equal((await counterplay.checkRepair(c,stop,repair,source)).status,'accepted')
      assert.equal((await counterplay.checkRepair(c,stop,plan,source)).status,'rejected')
      assert.equal((await counterplay.checkRepair(c,keep,plan,source)).status,'accepted')
      assert.equal((await counterplay.checkRepair(c,keep,repair,source)).reason,row.sameRepair)
    }
    await checkSolver(row.blind,propose(c.fen,list)[0],c,source)
    await checkSolver(row.aware,propose(c.fen,list,plan)[0],c,source)
    await checkSolver(row.rules,rulesOnly(c.fen),c,source)
    assert.deepEqual(row.alarms,[
      branch(c.fen,stop),branch(c.fen,keep),branch(c.fen,stop,plan),
      branch(c.fen,keep,plan),branch(c.fen,stop,repair)
    ])
    const local=await contrast(c,stop,reply,repair)
    assert.equal(local.kind,row.rulesFeedback)
    if(local.kind!=='withhold')assert.deepEqual(local,row.feedback)
    if(engine)assert.deepEqual(await contrast(c,stop,reply,repair,source),row.feedback)
    const expected=new Set(['rules','blind','aware'].filter(k=>row[k].full).map(k=>row[k].moves.join(' ')))
    expected.delete([stop,reply,repair].join(' '))
    for(const a of alternatives.filter(s=>s.n===row.n)){
      assert.equal(expected.delete([a.q,a.r,a.y].join(' ')),true)
      assert.deepEqual(row[a.k].moves,[a.q,a.r,a.y])
      assert.equal(a.differentProof,a.q!==stop||a.r!==reply)
      const local=await contrast(c,a.q,a.r,a.y)
      assert.equal(local.kind,a.rulesFeedback)
      if(local.kind!=='withhold')assert.deepEqual(local,a.feedback)
      if(engine)assert.deepEqual(await contrast(c,a.q,a.r,a.y,source),a.feedback)
    }
    assert.equal(expected.size,0)
    if(selected){
      console.log('Costly line',chess.sanLine(c.fen,[stop,plan,reply]).join(' '))
      console.log('Playable plan',chess.sanLine(c.fen,[keep,plan]).join(' '))
      console.log('Repaired line',chess.sanLine(c.fen,[stop,repair,...(row.feedback.sequence??[])]).join(' '))
      console.log(row.feedback.text??'No supported short contrast.')
    }
  }
}
// Optional concrete continuations from the implementation note.
async function studies(engine){
  const guard=counterplay.counterplayExample('guard')
  const q='c4d5',r='d5c6',y='d7d6'
  const session=counterplay.counterplaySession(engine.analyse)
  assert.equal((await counterplay.checkCounterplay(guard,q,r,session)).status,'accepted')
  assert.equal((await counterplay.checkRepair(guard,q,y,session)).status,'accepted')
  assert.equal((await contrast(guard,q,r,y,session)).kind,'withhold')
  const card=n=>{
    const row=data.find(x=>x.n===n)
    return {startFen:chess.INITIAL_FEN,fen:row.fen,moves:row.history.split(' ')}
  }
  for(const [c,before,move] of [
    [guard,[q,'a7a6',r,'b7c6'],'f3e5'],
    [guard,[q,y,r,'b7c6'],'f3e5'],
    [counterplay.counterplayExample('knight'),['c8g4','h2h3','g4f3'],'g2f3'],
    [card(10),['d6b7','b3b2','b7d8'],'a8d8'],
    [card(220),['d1d6','f4g2','f3g2'],'h3g2']
  ]){
    const {startFen,moves}=c
    const history={startFen,moves:[...moves,...before]}
    const at=search.replay(startFen,history.moves)
    assert.ok(at,'Invalid study move '+before.join(' '))
    console.log('After',chess.sanLine(c.fen,before).join(' '))
    for(const nodes of [150000,450000]){
      for(const force of [undefined,move]){
        const out=await engine.analyse(at.fen,{history,multiPv:1,nodes,clearHash:true,reproducible:true,searchMoves:force?[force]:undefined})
        const top=out.lines[0]
        console.log(' ',nodes,force?'restricted':'best',top.score,chess.sanLine(at.fen,top.pv.slice(0,4)).join(' '))
      }
    }
  }
}
const engine=useRecorded?(await import('./recorded.mjs')).recorded():withEngine?await launch():undefined
try{if(study)await studies(engine);else await run(engine)}finally{engine?.close()}
if(!study)console.log(cases.length,'exercises replayed.',useRecorded?'Archived grades replayed.':withEngine?'Engine grades checked.':'Board and policy checks only.')
