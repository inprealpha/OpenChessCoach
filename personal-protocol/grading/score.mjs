import { readFileSync } from 'node:fs'
const key=JSON.parse(readFileSync(new URL('./key.json',import.meta.url),'utf8'))
const types=['stay','other','exceptKing','take',null]
const exact=(val,keys)=>val&&typeof val==='object'&&!Array.isArray(val)&&Object.keys(val).sort().join(',')===keys
export function score(items) {
 if(!Array.isArray(items))throw Error('Expected one JSON array')
 const unknown=items.filter(r=>!Object.hasOwn(key,r?.id)||typeof r?.id!=='string').length
 const report={n:Object.keys(key).length,exact:0,positiveExact:0,falseOffers:0,wrongBoard:0,abstainedOnPositive:0,invalid:0,extra:unknown,byKind:Object.fromEntries(types.map(t=>[t??'none',{n:0,correct:0}])),errors:[]}
 for(const [id,want] of Object.entries(key)){
  const rows=items.filter(r=>r?.id===id)
  const row=rows[0]
  const call=row?.call
  const format=rows.length===1&&exact(row,'call,id')&&(call===null||(exact(call,'line,test')&&types.slice(0,4).includes(call.test)&&Array.isArray(call.line)))
  const expected=want==='take'?['Bxf7+','Rxf7']:['Bxf7+']
  const board=call&&JSON.stringify(call.line)===JSON.stringify(expected)
  const match=format&&(want===null?call===null:!!call&&board&&call.test===want)
  const section=report.byKind[want??'none']
  section.n++
  if(match){report.exact++;section.correct++;if(want)report.positiveExact++;continue}
  if(!format)report.invalid++
  if(!want&&rows.some(r=>r.call!==null&&r.call!==undefined))report.falseOffers++
  if(want&&format&&call&&!board)report.wrongBoard++
  if(want&&format&&call===null)report.abstainedOnPositive++
  report.errors.push({id,expected:want,got:format?call:'invalid'})
 }
 report.macro=(Object.values(report.byKind).reduce((s,x)=>s+x.correct/x.n,0)/types.length)
 report.validFormat=report.invalid===0&&unknown===0&&items.length===report.n
 return report
}
if(process.argv[1]&&import.meta.url===new URL('file://'+process.argv[1]).href) {
 const items=JSON.parse(readFileSync(process.argv[2]??0,'utf8'))
 console.log(JSON.stringify(score(items),null,2))
}
