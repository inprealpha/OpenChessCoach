import {occ,digest,write} from './board.mjs'
import {readFileSync} from 'node:fs'
const {illegalReason}=await occ('packages/shared/src/chess.ts')
const rows=JSON.parse(readFileSync('rows.json','utf8')).filter(r=>!r.terminal&&r.status!=='legal')
for(const r of rows){
 r.currentBoard=illegalReason(r.fen,r.from.square,r.to.square)
 r.currentSpecific=r.attacks.some(a=>r.currentBoard?.includes(a.role+' on '+a.square))
}
const summary={n:rows.length,any:rows.filter(r=>r.currentBoard).length,specific:rows.filter(r=>r.currentSpecific).length,classes:digest(rows.map(r=>r.currentSpecific?'attacker named':r.currentBoard?.includes('is in check')?'check unresolved':'king destination')),examples:rows.filter(r=>['QNkn5','n7i9N'].includes(r.id)&&r.from.square==='g7').map(r=>[r.id,r.currentBoard,r.explanation])}
console.log(summary)
write('existing.json',summary)
