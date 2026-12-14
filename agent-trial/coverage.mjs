import {dataset,digest,options,write,validate,moveFacts,readLine,outcomeOf,gradeMove} from './board.mjs'
import {readFileSync} from 'node:fs'
const rows=JSON.parse(readFileSync('rows.json','utf8'))
const games=dataset('packages/shared/test/fixtures/graded-games.json')
const played=[],bestReplies=[],counterfactual=[]
for(const {moves} of games.games){
 for(const [i,m] of moves.entries()){
   if(outcomeOf(m.fenAfter))continue
   const attempts=options(m.fenAfter,m.uci.slice(2,4))
   for(const o of attempts)validate(m.fenAfter,o)
   played.push({grade:m.grade,ply:m.ply,san:m.san,fen:m.fenAfter,attempts})
   const best=m.candidates[0]
   const replies=moves[i+1]?.candidates??[]
   const reply=replies[0]
   if(!reply)continue
   const [replyPly]=readLine(m.fenAfter,[reply.uci])
   if(!outcomeOf(replyPly.fenAfter)){
     const attempts=options(replyPly.fenAfter,replyPly.to)
     for(const o of attempts)validate(replyPly.fenAfter,o)
     bestReplies.push({grade:m.grade,ply:m.ply,san:m.san,reply:reply.san,fen:replyPly.fenAfter,attempts})
   }
   if(['Best','Good'].includes(m.grade))continue
   const playedFacts=moveFacts(m.fenBefore,m.uci,reply.pv)
   const bestFacts=moveFacts(m.fenBefore,best.uci,best.pv.slice(1))
   const lost=fs=>fs.filter(f=>f.kind==='leaves').map(f=>f.loose.piece.role+':'+f.loose.piece.square)
   const commonLoss=lost(playedFacts).filter(x=>lost(bestFacts).includes(x))
   let commonReply=0
   while(commonReply<reply.pv.length&&reply.pv[commonReply]===best.pv[commonReply+1])commonReply++
   counterfactual.push({ply:m.ply,grade:m.grade,fen:m.fenBefore,actual:m.san,reply:reply.san,best:best.san,lostActual:lost(playedFacts),lostBest:lost(bestFacts),commonLoss,commonReply,actualPath:[m.uci,...reply.pv],bestPath:best.pv})
 }
}
function counts(positions){
 const attempts=positions.flatMap(x=>x.attempts)
 return {positions:positions.length,withAttempt:positions.filter(x=>x.attempts.length).length,withIllegal:positions.filter(x=>x.attempts.some(a=>a.status!=='legal')).length,attempts:digest(attempts.map(x=>x.status))}
}
function pairSummary(rs) {
 const bins={}
 for(const r of rs) {
   const key=[r.from.side,r.from.role,r.uci,r.to.role,r.preceding.at(-1)].join(' ')
   ;(bins[key]??=[]).push(r)
 }
 const mixed=Object.entries(bins).filter(([k,xs])=>xs.some(x=>x.status==='legal')&&xs.some(x=>x.status!=='legal'))
 return {groupsWithOppositeLabels:mixed.length,probesWithMatches:mixed.reduce((n,[k,xs])=>n+xs.length,0),idsWithMatches:new Set(mixed.flatMap(([k,xs])=>xs.map(x=>x.id))).size,examples:mixed.map(([k,xs])=>({k,tally:digest(xs.map(x=>x.status)),ids:xs.map(x=>x.id)}))}
}
const low=x=>['Blunder','Mistake'].includes(x.grade)
const summarize=xs=>({total:xs.length,sameExposure:xs.filter(x=>x.commonLoss.length).length,sameTopReply:xs.filter(x=>x.commonReply>0).length})
const result={source:{engine:games.engine,games:games.games.length},played:counts(played),playedWorst:counts(played.filter(low)),bestReply:counts(bestReplies),bestReplyWorst:counts(bestReplies.filter(low)),counterfactual:summarize(counterfactual),counterfactualWorst:summarize(counterfactual.filter(low)),pairsFirst:pairSummary(rows.filter(x=>x.first&&!x.terminal)),pairsAll:pairSummary(rows.filter(x=>!x.terminal))}
write('coverage.json',result);write('fixture-probes.json',{played,bestReplies,counterfactual})
console.log(JSON.stringify({...result,pairsFirst:{...result.pairsFirst,examples:undefined},pairsAll:{...result.pairsAll,examples:undefined}},null,2))
for(const x of counterfactual.filter(x=>x.commonReply||x.commonLoss.length).slice(0,4))console.log(x)
