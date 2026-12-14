import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { strict as assert } from 'node:assert'
import { legalMoves, playLine, playUci, positionKey, INITIAL_FEN, outcomeOfLine } from '../paper/packages/shared/src/chess.ts'
import { teaching, placement, scores } from './corpus.mjs'
const examples=JSON.parse(readFileSync(process.argv[2]??'examples.json','utf8'))
const {excluded,counts}=teaching()
const require=createRequire(new URL('../paper/package.json',import.meta.url))
const sf=await require('stockfish')('lite-single')
function perft(fen){
 return new Promise((resolve,reject)=>{
    const moves=[]
    const until=setTimeout(()=>reject(new Error('Stockfish perft timeout')),5000)
    sf.listener=line=>{
      const m=/^([a-h][1-8][a-h][1-8][qrnb]?): 1$/.exec(line)
      if(m)moves.push(m[1])
      const done=/^Nodes searched: (\d+)/.exec(line)
      if(done){clearTimeout(until);assert.equal(+done[1],moves.length); resolve(moves.sort())}
    }
    sf.sendCommand('position fen '+fen)
    sf.sendCommand('go perft 1')
 })
}
const book=new Set(), lines=[], results=[]
for(const [question,pair] of Object.entries(examples)){
 const boards=[]
 for(const row of pair){
   const full=[...row.moves,...row.horizon]
   const line=playLine(INITIAL_FEN,full)
   assert.equal(line.length,full.length)
   lines.push({prefix:line.map(m=>m.san),found:0})
   const last=line[row.moves.length-1]
   const fen=last.fenAfter
   assert(!book.has(positionKey(fen)))
   book.add(positionKey(fen))
   for(const [j,p] of line.entries()){
     if(j<line.length-1)assert(!outcomeOfLine(INITIAL_FEN,line.slice(0,j+1)))
     if(j>=row.moves.length-2)assert(!excluded.has(placement(p.fenAfter)),question)
   }
   const fish=await perft(fen)
   assert.deepEqual(legalMoves(fen).sort(),fish,question)
   const values=fish.map(u=>({uci:u,san:playUci(fen,u).san}))
   const alternatives=values.filter(r=>{
     const king=r.san.startsWith('K')
     const capture=r.uci.slice(2,4)===last.uci.slice(2,4)
     if(question==='take'||question==='afterRook')return capture
     if(question==='stay')return !king
     if(question==='king')return king&&capture
     if(question==='other')return !king&&capture
     if(question==='decline')return !capture
     if(question==='exceptKing')return !(king&&capture)
     throw Error('Unexpected question')
   })
   const index=boards.length
   assert.equal(!!alternatives.length,index===0,question)
   if(index===0&&!(question==="exceptKing"&&process.argv[2]==="later.json"))assert(alternatives.some(r=>r.uci===row.horizon[0]),'A played witness to '+question)
   boards.push({fen,anchor:last.san,legal:values.map(m=>m.san),witness:alternatives.map(r=>r.san),horizon:line.slice(row.moves.length).map(m=>m.san),fish})
 }
 if(question!=='afterRook'){
   assert.equal(boards[0].fish.length,boards[1].fish.length+1)
   for(const u of boards[1].fish)assert(boards[0].fish.includes(u))
 }
 results.push({question,boards})
}
for await (const {moves} of scores()){
 for(const row of lines)if(row.prefix.every((m,j)=>moves[j]===m))row.found++
}
assert(lines.every(row=>row.found>=1))
console.log('One-ply move sets agree with Stockfish,',lines.length,'legal paths with scores in archive. Prefix frequencies',lines.map(x=>x.found))
console.log('Excluded placements',counts.excludedPlacements)
writeFileSync(process.argv[3]??'rules-receipt.json',JSON.stringify({counts,prefixCounts:lines.map(x=>x.found),results},null,2)+'\n')
