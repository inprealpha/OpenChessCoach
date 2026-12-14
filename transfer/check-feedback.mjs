// Independent comparison of archived captions with the application implementation.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {load,counterplay,chess,lines} from './project.mjs'
import {recorded} from './recorded.mjs'

const {counterplayFeedback,checkedCounterplayFeedback}=await load('counterplay-feedback')
const rows=name=>fs.readFileSync(new URL(name,import.meta.url),'utf8').trim().split('\n').map(s=>JSON.parse(s))
const base=rows('cases.jsonl')
const cards=new Map(base.map(row=>{
  const moves=row.history.split(' ').filter(Boolean)
  const [keep,stop,plan,reply,repair]=row.line.split(' ')
  return [row.n,{startFen:chess.INITIAL_FEN,moves,fen:row.fen,ply:moves.length+2,side:chess.otherSide(chess.turnOf(row.fen)),
    played:row.actualMistake?stop:keep,keep,stop,plan,reply,repair}]
}))
const sample=[...base,...rows('alternatives.jsonl'),...rows('examples.jsonl')]
let local=0,explained=0,roots=0
const e=recorded()
for(const row of sample){
  const c=row.name?counterplay.counterplayExample(row.name):cards.get(row.n)
  const {q=c.stop,r=c.reply,y=c.repair}=row
  let count=0
  const session=counterplay.counterplaySession((fen,opts)=>{count++;return e.analyse(fen,opts)})
  const basic=counterplayFeedback(c,q,r,y)
  const checked=await checkedCounterplayFeedback(c,q,r,y,session)
  const key=String(row.name??row.n)+' '+[q,r,y].join(' ')
  assert.equal(!!basic,row.rulesFeedback!=='withhold',key)
  assert.equal(checked?.caption,row.feedback.text,key)
  assert.deepEqual(checked?.continuation,row.feedback.sequence,key)
  assert.equal(count,row.extraRoots,key)
  if(basic)assert.deepEqual(basic,checked,key)
  if(checked){
    const [setup,x,hit]=lines.readLine(c.fen,[q,c.plan,r])
    const [alt]=lines.readLine(setup.fenAfter,[y])
    const role=hit.san.endsWith('#')?'king':hit.captured
    for(const [fen,square] of [[x.fenAfter,checked.planSquare],[alt.fenAfter,checked.repairSquare]]){
      assert(chess.piecesOf(fen).some(p=>p.square===square&&p.color===c.side&&p.role===role),key)
    }
    const moves=chess.playLine(alt.fenAfter,checked.continuation)
    assert.deepEqual(moves.map(m=>m.uci),checked.continuation,key)
    for(const move of moves)assert(checked.caption.includes(move.san),key)
  }
  if(basic)local++
  if(checked)explained++
  roots+=count
}
assert.equal(sample.length,244)
console.log('Verified application feedback for',sample.length,'submissions',{local,explained,roots})
e.close()
