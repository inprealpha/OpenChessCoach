// Read-only use of OpenChessCoach and its bundled CC0 puzzle data.
import {readFileSync, writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
export const root=resolve(process.env.OCC_PATH ?? '../OpenChessCoach')
export const occ=async p=>import(pathToFileURL(resolve(root,p)).href)
export const dataset=p=>JSON.parse(readFileSync(resolve(root,p),'utf8'))
export const write=(name,data)=>writeFileSync(name,JSON.stringify(data,null,2)+'\n')
export const {positionFromFen,playUci,playSan,legalMoves,otherSide,turnOf,piecesOf,sanLine,outcomeOf}=await occ('packages/shared/src/chess.ts')
export const {moveFacts,readLine,describeFact,lineOutcome}=await occ('packages/shared/src/coach/explain.ts')
export const {placeQuestion}=await occ('packages/shared/src/coach/engine-tool.ts')
export const {buildBrief}=await occ('packages/shared/src/coach/brief.ts')
export const {SYSTEM_PROMPT,userPrompt,engineToolPrompt}=await occ('packages/backend/src/coach/prompts.ts')
export const {gradeMove}=await occ('packages/shared/src/grader.ts')
export const index=s=>s.charCodeAt(0)-97+8*(Number(s[1])-1)
export const square=i=>'abcdefgh'[i%8]+String(1+Math.floor(i/8))
export const pretty=({role,square})=>role+' on '+square
export const digest=xs=>Object.fromEntries([...new Set(xs)].sort().map(x=>[x,xs.filter(y=>y===x).length]))
export const stats=nums=>{const s=[...nums].sort((a,b)=>a-b),q=p=>s[Math.round(p*(s.length-1))];return {n:s.length,min:q(0),p50:q(.5),p95:q(.95),max:q(1)}}
export const puzzleRows=['puzzles','theme-puzzles'].flatMap(n=>dataset('data/'+n+'.json').puzzles)
export const piece=(p,i)=>({square:square(i),role:p.board.get(i).role,side:p.board.get(i).color})
// Only ordinary captures on the last played square. Excludes en passant and promotions.
// The app's rules library establishes legality. On a failed capture, explain which
// line is still open or would open. We never return the failed attempt as a move.
export function options(fen,lastSquare) {
  const p=positionFromFen(fen),who=p.turn,other=otherSide(who)
  const dest=index(lastSquare), target=p.board.get(dest)
  if(!target||target.color===who||target.role==='king')return []
  const before=p.ctx()
  return [...p.kingAttackers(dest,who,p.board.occupied)].flatMap(src=>{
    const from=piece(p,src), to=piece(p,dest)
    if(from.role==='pawn'&&/[18]$/.test(lastSquare))return []
    const uci=from.square+to.square
    const base={from,to,uci}
    if(p.isLegal({from:src,to:dest}))return [{...base,status:'legal'}]
    const probe=p.clone()
    // Nested simulation is only for deriving a reason. Never emit this hypothetical position.
    probe.play({from:src,to:dest})
    const king=probe.board.kingOf(who)
    const attackers=[...probe.kingAttackers(king,other,probe.board.occupied)]
    if(!attackers.length)return [{...base,status:'unresolved'}]
    const roles=attackers.map(i=>({...piece(probe,i),wasGivingCheck:before.checkers.has(i)}))
    const status=from.role==='king'?'unsafe king':roles.some(a=>a.wasGivingCheck)?'check remains':'new line'
    return [{...base,status,king:square(king),attacks:roles}]
  })
}
export function render(opt) {
  const {from,to,status,king,attacks}=opt
  const side=from.side==='white'?'White':'Black'
  const a=attacks?.find(a=>a.wasGivingCheck)??attacks?.[0]
  if(status==='new line')return `Moving the ${pretty(from)} would expose ${side}’s king on ${king} to the ${pretty(a)}. That ${from.role} can’t take on ${to.square}.`
  if(status==='check remains')return `The ${pretty(a)} would still be checking ${side}’s king on ${king}. The ${pretty(from)} can’t answer that check by taking on ${to.square}.`
  if(status==='unsafe king')return `${side}’s king can’t take on ${to.square}. The ${pretty(a)} would attack it there.`
  if(status==='legal')return `The ${pretty(from)} can legally take on ${to.square}. Whether that helps is a separate question.`
  return 'Show me which capture you mean.'
}
// Alternative independent geometry check: manual board rays, jumps and occupancy,
// used only for validation. The app remains authoritative about legality.
function threatens(map,src,dst) {
  const {role,side}=map.get(src)
  const dx=dst%8-src%8,dy=(dst>>3)-(src>>3),x=Math.abs(dx),y=Math.abs(dy)
  if(!x&&!y)return false
  if(role==='king')return Math.max(x,y)===1
  if(role==='pawn')return x===1&&dy===(side==='white'?1:-1)
  if(role==='knight')return x*y===2
  if(!((role!=='bishop'&&(x===0||y===0))||(role!=='rook'&&x===y)))return false
  const d=Math.sign(dx)+8*Math.sign(dy)
  for(let i=src+d;i!==dst;i+=d)if(map.has(i))return false
  return true
}
export function validate(fen,option) {
  const {from,to,uci,status}=option
  const map=new Map(piecesOf(fen).map(x=>[index(x.square),{...x,side:x.color}]))
  assert(threatens(map,index(from.square),index(to.square)))
  map.delete(index(from.square));map.set(index(to.square),from)
  const king=[...map].find(([,p])=>p.role==='king'&&p.side===from.side)[0]
  const unsafe=[...map].filter(([i,p])=>p.side!==from.side&&threatens(map,i,king)).map(([i])=>square(i)).sort()
  assert.deepEqual(unsafe,(option.attacks??[]).map(a=>a.square).sort())
  assert.equal(status==='legal',!unsafe.length)
  assert.equal(status==='legal',legalMoves(fen).includes(uci))
  if(unsafe.length)assert.equal(option.king,square(king))
}
