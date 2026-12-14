import {digest,stats,puzzleRows,readLine,moveFacts,options,render,lineOutcome,write,validate,outcomeOf} from './board.mjs'
import assert from 'node:assert/strict'
const rows=[],latencies=[]
let positions=0,decisionPositions=0
for(const p of puzzleRows) {
  const plies=readLine(p.fen,p.moves)
  assert.equal(plies.length,p.moves.length)
  for(let j=1;j<plies.length;j+=2) {
    positions++
    const m=plies[j],fen=m.fenAfter
    const terminal=Boolean(outcomeOf(fen))
    if(!terminal)decisionPositions++
    const t0=performance.now()
    const opts=options(fen,m.to)
    latencies.push(performance.now()-t0)
    if(!opts.length)continue
    const facts=moveFacts(plies[j-1].fenAfter,m.uci,p.moves.slice(j+1))
    const mateGuards=lineOutcome(m.side,[m]).mate?.guardedBy??[]
    for(const opt of opts) {
      validate(fen,opt)
      const pin=facts.some(f=>f.kind==='pinned-attackers'&&f.pins.some(pin=>pin.piece.square===opt.from.square))
      const guard=opt.from.role==='king'&&mateGuards.some(x=>opt.attacks?.some(a=>a.square===x.square))
      rows.push({id:p.id,lesson:p.lessonId,j,terminal,fen,preceding:plies.slice(0,j+1).map(m=>m.san),first:j===1,pin,guard,...opt,explanation:render(opt),coexists:opts.some(other=>other!==opt&&other.status==='legal'),onSolution:p.moves[j+1]===opt.uci})
    }
  }
}
function summarize(xs){
 const invalid=xs.filter(x=>x.status!=='legal')
 const count=xs=>new Set(xs.map(x=>x.id+'@'+x.j)).size
 return {probes:xs.length,status:digest(xs.map(x=>x.status)),positionsWithProbe:count(xs),positionsWithIllegal:count(invalid),illegalWithLegalAlternative:invalid.filter(x=>x.coexists).length,existingPinFacts:invalid.filter(x=>x.pin).length,existingMateGuardFacts:invalid.filter(x=>x.guard).length,
  withoutThoseTwoFacts:invalid.filter(x=>!x.pin&&!x.guard).length,byRole:digest(invalid.map(x=>x.from.role)),legalNotPlayed:xs.filter(x=>x.status==='legal'&&!x.onSolution).length}
}
const results={puzzles:puzzleRows.length,solutionPositions:positions,nonterminalSolutionPositions:decisionPositions,all:summarize(rows),nonterminal:summarize(rows.filter(x=>!x.terminal)),first:summarize(rows.filter(x=>x.first)),firstNonterminal:summarize(rows.filter(x=>x.first&&!x.terminal)),optionsLatencyMicroseconds:stats(latencies.map(x=>Math.round(1000*x)))}
write('scan.json',results);write('rows.json',rows)
console.log(JSON.stringify(results,null,2))
for(const status of ['new line','check remains','unsafe king','legal'])console.log(status,rows.filter(x=>x.status===status&&x.first&&!x.terminal&&(!x.pin||x.id==='5faJv')).slice(0,5).map(x=>[x.id,x.preceding,x.explanation]))
