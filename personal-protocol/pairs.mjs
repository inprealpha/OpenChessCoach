// Choose independently played replies. For the six questions at the checking move,
// add or remove one legal UCI reply while holding every other reply fixed.
import { writeFileSync } from 'node:fs'
import { allRoots, bankRoots, defaultAll } from './branch-lib.mjs'
import {legalMoves} from '../paper/packages/shared/src/chess.ts'

function unpack(root) {
 const key=root.key.split(' ')
 const board=key[0].replaceAll('/','').replace(/[1-8]/g,n=>'.'.repeat(Number(n)))
 const last=root.prefix.split(' ').at(-1)
 const side=last[3]==='7'?'b':'w'
 const replies=root.profile.split(' ').map(m=>m.replace(/[+#]/g,'')).sort()
 const kx='Kx'+last.slice(2,4)
 const non=replies.filter(r=>!r.startsWith('K')), kings=replies.filter(r=>r.startsWith('K'))
 const take=replies.filter(r=>r.includes('x'))
 const answer=root.next.split(' ')[0]
 const king=answer.slice(0,2)===root.kingAt
 const capture=answer.slice(2,4)===last.slice(2,4)
 const useRook=root.rookStatus?.move===answer
 const after=useRook&&root.next.split(' ')[1]
 return {...root,legal:legalMoves(root.key+' 0 1'),board,last,side,replies,kingTake:replies.includes(kx),non,kings,take,answer,king,capture,useRook,after,
  rights:key[2],ply:root.prefix.split(' ').length,seenKing:king&&capture,
  signature:board.split('').sort().join('')}
}
const eligible=allRoots().filter(bankRoots).map(unpack)
const groups=Map.groupBy(eligible,r=>r.san+'/'+r.kingAt+'/'+r.last)
function replyKind(m) {
 return m.startsWith('K')?m.includes('x')?'kt':'ka':m.includes('x')?'ot':'na'
}
function distance(a,b) {
 const delta=[]
 for(let i=0;i<64;i++)if(a.board[i]!==b.board[i])delta.push(String.fromCharCode(97+i%8)+(8-(i>>3))+':'+a.board[i]+b.board[i])
 return delta
}
function score(a,b,d,visible) {
 const delta=distance(a,b)
 const max=Math.max(a.ply,b.ply)
 const matches=a.signature===b.signature
 return {value:10*delta.length+(matches?0:9)+(a.rights===b.rights?0:2)+0.25*Math.abs(a.ply-b.ply)+0.1*max+(visible?0:45),delta,matches,max}
}
const pairs={},summary={}
function put(d,a,b,visible,more={}){
 const x=summary[d]??={n:0,visible:0}
 x.n++
 if(visible)x.visible++
 const result={yes:a.id,no:b.id,changes:score(a,b,d,visible),visible,profiles:[a.profile,b.profile],...more}
 const p=pairs[d]??=[]
 p.push(result)
}
for(let list of groups.values())for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){
 let a=list[i], b=list[j]
 if(a.replies.length<b.replies.length)[a,b]=[b,a]
 if(a.replies.length!==b.replies.length+1 || b.replies.some(r=>!a.replies.includes(r)))continue
 if(a.prefix.startsWith(b.prefix)||b.prefix.startsWith(a.prefix)||b.legal.some(u=>!a.legal.includes(u)))continue
 const added=a.replies.find(r=>!b.replies.includes(r))
 const k=replyKind(added)
 const visible=!b.legal.includes(a.answer)
 if(!b.take.length&&a.take.length)put('take',a,b,visible,{added})
 if(k==='kt'&&a.non.length&&b.non.length)put('king',a,b,visible,{added})
 if(k==='ot' && b.kingTake && !b.non.length && b.kings.length>1)put('other',a,b,visible,{added})
 if(k==='ka'&&b.take.length===b.replies.length&&b.non.length)put('decline',a,b,visible,{added})
 if(k==='ot'&&!b.non.length&&!b.kingTake)put('stay',a,b,visible,{added})
 if(k==='ka'&&b.kingTake&&b.replies.length===1)put('exceptKing',a,b,visible,{added})
 if(k==='kt'&&a.useRook&&b.useRook&&a.after&&b.after&&!a.rookStatus.takes.length&&b.rookStatus.takes.length&&a.answer===b.answer){
    put('afterRook',b,a,b.rookStatus.takes.includes(b.after),{added})
 }
}
let shortlist={}
const out={}
for(const d of defaultAll) {
 const list=pairs[d]??[]; if(process.argv.includes('--closest'))for(const a of list)if(!a.visible)a.changes.value-=45
 list.sort((a,b)=>a.changes.value-b.changes.value||a.yes.localeCompare(b.yes))
 const selected=[]
 for(let side of ['Bxf7+','Bxf2+']){
  const used=new Set()
  let n=0
  for(const p of list) {
   const a=eligible.find(x=>x.id===p.yes)
   if(a.san!==side||used.has(p.yes)||used.has(p.no))continue
   const b=eligible.find(x=>x.id===p.no)
   used.add(p.yes);used.add(p.no)
   selected.push(p)
   if(++n>=5)break
  }
 }
 shortlist[d]=selected
 out[d]=selected.map(({yes,no,changes,added,visible,profiles})=>[yes,no,added,visible,changes.delta.length,changes.matches,profiles.join(' / ')])
}
console.table(summary)
for(let [d,rows] of Object.entries(out)) { console.log('==',d);console.table(rows.slice(0,6)) }
writeFileSync(process.argv.includes('--closest')?'closest.json':'shortlist.json',JSON.stringify({summary,shortlist},null,2)+'\n')
