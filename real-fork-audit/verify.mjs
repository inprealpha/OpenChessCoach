import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
if (!process.env.OCC_REPO) throw Error('Set OCC_REPO to a compatible local application checkout')
const shared = file => pathToFileURL(resolve(process.env.OCC_REPO, 'packages/shared/src', file)).href
// Recheck legal captures and Stockfish grades with the app's own chess and grading code.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const { INITIAL_FEN, legalMoves, piecesOf, playUci, positionKey } = await import(shared('chess.ts'))
const { gradeMove, isSoundGrade, isBadGrade } = await import(shared('grader.ts'))
import { questions } from './question.mjs'
const all=JSON.parse(readFileSync('mirror-options.json','utf8'))
const choices=all.filter(([p,w])=>w.seen_strict).sort((a,b)=>b[1].seen_strict-a[1].seen_strict)
const budget=Number(process.argv[2] ?? 30000)
assert([30000,150000,450000].includes(budget),'Choose a recorded node budget')
const scores=new Map(readFileSync(`eval-${budget}.jsonl`,'utf8').trim().split('\n').map(row=>JSON.parse(row)))
function tally(fen,move) {
  const id=s=>createHash('sha256').update(positionKey(s)).digest('hex').slice(0,24)
  const after=playUci(fen,move)
  assert(after)
  const best=scores.get(id(fen)), played=scores.get(id(after.fenAfter))
  const cp=(s,sign)=>s.mate===null?{cp:sign*s.cp}:{mate:sign*s.mate}
  return gradeMove({best:cp(best,1),played:cp(played,-1),isTopMove:best.move===move,givesMate:after.san.endsWith('#')}).grade
}
const outcome={patterns:choices.length,positions:scores.size,accounts:0,soundBoth:0,swing:0,nonPawn:0,changedSound:0,changedBad:0,followSound:0,topTwo:0,replyGroups:0}
const groups=new Map()
for(const [i,[[a,b,m,x],w]] of choices.entries()) {
  const [A,B]=[a,b].map(p=>p+' 0 1')
  const aa=playUci(A,m),bb=playUci(B,m)
  assert(aa && bb && aa.san===bb.san)
  const t=x.slice(2)
  const piece=fen=>piecesOf(fen).find(p=>p.square===t)
  const target=piece(bb.fenAfter)
  assert(target && target.color===A.split(' ')[1].replace('w','white').replace(/^b$/,'black'))
  assert.deepEqual(target,piece(aa.fenAfter))
  assert(!legalMoves(aa.fenAfter).some(move=>move.slice(2,4)===t))
  assert(legalMoves(bb.fenAfter).includes(x))
  const ga=tally(A,m),gb=tally(B,m),gc=tally(bb.fenAfter,x)
  const n=w.seen_strict
  outcome.accounts+=n
  if (isSoundGrade(gb)) outcome.changedSound+=n
  if (isBadGrade(gb)) outcome.changedBad+=n
  if (isSoundGrade(gc)) outcome.followSound+=n
  if (isSoundGrade(ga)&&isSoundGrade(gb)) outcome.soundBoth+=n
  if (isSoundGrade(ga)&&isBadGrade(gb)&&isSoundGrade(gc)) outcome.swing+=n
  if (target.role!=='pawn') outcome.nonPawn+=n
  if(i<2) outcome.topTwo+=n
  const group=b+' '+m+x
  groups.set(group,(groups.get(group)??0)+n)
}
outcome.replyGroups=groups.size
outcome.mostCommonReplyCount=Math.max(...groups.values())
const source=JSON.parse(readFileSync(`mirror-seen_strict-0-${budget}.json`,'utf8'))
const chk=source.metrics.seen_strict
for(const [a,b] of Object.entries({accounts:'total',soundBoth:'both_sound',changedSound:'repeat_sound',changedBad:'repeat_bad',swing:'swing',followSound:'follow_sound'})) assert.equal(outcome[a],chk[b])
// Reconstruct the leading naturally occurring pair, if it fits two opening plies.
// Smoke-test the linked-history prototype using transient numeric ids.
const [[a,b,m,x]]=choices[0]
assert.equal(groups.get(b+' '+m+x),outcome.mostCommonReplyCount)
const routes=new Map()
for(const lead of legalMoves(INITIAL_FEN)){
  const anchor=playUci(INITIAL_FEN,lead).fenAfter
  for(const r of legalMoves(anchor)){
    const p=positionKey(playUci(anchor,r).fenAfter)
    if(p===a||p===b) routes.set(p,[lead,r])
  }
}
const games=[a,b].map((p,i)=>({id:i+1,playerSide:'white',date:null,moves:[...routes.get(p),m,...(i?[x]:[])]}))
const probe=questions(games)
assert(probe?.answer.uci===x&&probe.seen)
assert(!questions([games[0],games[0]]))
assert(!questions(games.map(g=>({...g,moves:g.moves.slice(0,3)}))))
outcome.prototypeSmoke=true
if (budget===30000) assert.deepEqual(outcome,JSON.parse(readFileSync('verified.json','utf8')))
console.log(outcome)
