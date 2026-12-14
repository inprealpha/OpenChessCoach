// No tags are retained. Positions exposed by teaching data are excluded by placement,
// independently of clocks, castling and en passant. Actual play keeps full rights.
import { createReadStream, readFileSync, readdirSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { createZstdDecompress } from 'node:zlib'
import { createHash } from 'node:crypto'
import { playUci, playLine, INITIAL_FEN } from '../paper/packages/shared/src/chess.ts'

const read = p=>JSON.parse(readFileSync(p,'utf8'))
export const archive = '../transfer-bank/2013-01.pgn.zst'
export const placement = fen=>fen.split(' ')[0]
export const fingerprint=seq=> createHash('sha256').update(seq.join(' ')).digest('hex').slice(0,16)
export async function* scores(){
 const source=createReadStream(archive).pipe(createZstdDecompress())
 let ordinal=0
 for await (const line of createInterface({input:source,crlfDelay:Infinity})) {
   if(!line.startsWith('1.'))continue
   ordinal++
   const raw=line.replace(/\{[^}]*\}/g,' ').trim()
   const moves=raw.split(/\s+/).filter(t=>!t.endsWith('.')).map(t=>t.replace(/[?!]+$/g,''))
   const result=moves.pop()
   if(!['0-1','1-0','1/2-1/2','*'].includes(result))throw Error('Unexpected score at '+ordinal)
   yield {ordinal,moves}
 }
}
export function teaching(){
 const digest = x=>createHash('sha256').update(x).digest('hex')
 const hashes = new Set(read('placement-exclusions.json')), counts={}
 const excluded = {has:x=>hashes.has(digest(x)),get size(){return hashes.size}}
 const add = fen=>hashes.add(digest(placement(fen)))
 const seq=(fen,moves)=>{
   add(fen)
   for(const u of moves){
     const next=playUci(fen,u)
     if(!next)throw Error('Invalid source '+u+' '+fen)
     add(next.fenAfter)
     fen=next.fenAfter
   }
   return fen
 }
 const bank=read('../transfer-bank/bank.json')
 if(bank.version!==2)throw Error('Expected the public diagram bank')
 counts.transferRoots=bank.roots.length
 counts.afterTransfer=excluded.size
 for(let name of ['puzzles','theme-puzzles']){
  const rows=read('../paper/data/'+name+'.json').puzzles
  counts[name]=rows.length
  for(let row of rows)seq(row.fen,row.moves)
 }
 counts.afterPuzzles=excluded.size
 let lessons=0
 for(const name of readdirSync('../paper/data/lessons')){
   if(!name.endsWith('.json'))continue
   for(const part of read('../paper/data/lessons/'+name).parts??[]){
     seq(part.fen,part.mainLine)
     for(const node of part.nodes??[])if(node.fen)add(node.fen)
     lessons++
   }
 }
 counts.lessonParts=lessons
 counts.afterLessons=excluded.size
 for(const game of read('../paper/packages/shared/test/fixtures/graded-games.json').games){
   seq(INITIAL_FEN,game.moves.map(m=>m.uci))
 }
 counts.goldenGames=8
 counts.excludedPlacements=excluded.size
 return {excluded,counts}
}
