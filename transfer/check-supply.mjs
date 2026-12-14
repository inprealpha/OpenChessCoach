// Use only with local grades from the companion selection rebuild.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {counterplay} from './project.mjs'
import {recorded} from './recorded.mjs'
const rows=file=>fs.readFileSync(file,'utf8').trim().split('\n').map(JSON.parse)
if(!process.argv[2]) throw Error('Pass the local path to fresh-grades.jsonl')
const grades=rows(process.argv[2])
const bands=[0,1,2,3].map(b=>grades.filter(row=>row.band===b))
assert.deepEqual(bands.map(x=>x.length),[64,64,64,64])
const cases=new Map(rows(new URL('cases.jsonl',import.meta.url)).map(row=>[row.n,row]))
const e=recorded()
let selected=0,first=0
for(let i=0;i<256;i++){
  const row=bands[i%4][Math.floor(i/4)]
  const source=counterplay.counterplaySession(e.analyse)
  const card=await counterplay.findCounterplay(row.moves,row.side,source)
  const expected=cases.get(i+1)
  assert.equal(!!card,!!expected,'Selection at row '+(i+1))
  if(!card)continue
  assert.equal(card.moves.join(' '),expected.history)
  assert.equal(card.fen,expected.fen)
  assert.equal([card.keep,card.stop,card.plan,card.reply,card.repair].join(' '),expected.line)
  assert.equal(card.played,expected.actualMistake?card.stop:card.keep)
  selected++
  if(i<96)first++
}
assert.deepEqual([first,selected],[49,144])
console.log('First 96 games',first,'selected. Next 160 games',selected-first,'selected.')
e.close()
