import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {Chess,fenOf,san,makeUci,push,compareBranches,convergences} from './core.mjs'
const data = fs.readFileSync(new URL('./reserve.json',import.meta.url))
if (createHash('sha256').update(data).digest('hex')!=='1b959c05f1c91fa84ca99f1ea01a6bceeb7988c09c09f1bf67363bce34e84b09') throw Error('Unexpected games')
const groups = JSON.parse(data)
const bank = []
for (const [month,group] of Object.entries(groups)) {
  const counts = {month,games:group.length,decisions:0,flips:0,line:0,transposes:0,tactical:0,lineTransposes:0,lineTactical:0}
  for(const [id,words] of Object.entries(group)) {
    let p = Chess.default(), prev
    for(const word of words.split(' ')) {
      const c = san.parseSan(p,word)
      if (!c || !p.isLegal(c)) throw Error('Bad SAN '+word)
      if (prev) {
        const {p:parent,m} = prev
        const result = compareBranches(parent,m,c)
        const kinds = new Set()
        counts.decisions++
        for (const item of result.alternatives) {
          const {outcomes,variant,m:alt} = item
          if (!outcomes.length) continue
          const same = convergences(result.seen,variant,m,alt)
          const tactical = same.some(x=>x.tactical)
          kinds.add('flips')
          if (same.length) kinds.add('transposes')
          if (tactical) kinds.add('tactical')
          if (outcomes.includes('line')) {
            kinds.add('line')
            if (same.length) kinds.add('lineTransposes')
            if (tactical) kinds.add('lineTactical')
          }
          if (outcomes.includes('line') || outcomes.includes('mate') || tactical) bank.push({
            month,id,fen:fenOf(parent),observed:makeUci(m),candidate:makeUci(c),alternative:makeUci(alt),
            flags:outcomes,observedCaptured:!!result.seen.captures.length,converged:same.map(({a,b,tactical})=>[a,b,tactical])
          })
        }
        for(const kind of kinds) counts[kind]++
      }
      prev={p,m:c}
      p=push(p,c)
    }
  }
  console.error(JSON.stringify(counts))
}
const unique = new Map()
for (const row of bank) {
  if (!row.flags.includes('line') || !row.converged.some(z=>z[2])) continue
  const key = row.month+'|'+row.id+'|'+row.fen
  if (!unique.has(key)) unique.set(key,{...row, game:row.id, id:row.month+'/'+row.id+'/'+unique.size})
}
console.log(JSON.stringify(process.argv.includes('--all') ? bank : [...unique.values()]))
