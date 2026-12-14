// Inspect representations without sending a prompt to any model.
// Both variants see the same synthetic history, cut off before the next exercise.
import assert from 'node:assert/strict'
import {Lesson} from './lesson.mjs'
const dialog=[
  {by:'coach',id:'h1',intent:'fork',text:'My first guess is that the knight fork came as a surprise.'},
  {by:'student',id:'s1',intent:'fork',text:'I covered c7. I thought they would go there immediately.'},
  {by:'student',id:'s2',intent:'saw-capture',replaces:['s1'],text:'Wait. I had also seen Bxa6 and I was going to take back.'},
  {by:'student',id:'s3',intent:'d8',replaces:['s2'],text:'The place I lost the thread was after Nxc7. I thought the king had d8.'},
  {by:'coach',id:'h2',intent:'fork',text:'The old note said “practice knight forks”. You corrected that.'}
]
const t=new Lesson()
t.permit()
for(const event of dialog)t.add(event)
const raw={source:t.brief().source,history:dialog.map(({by,id,text})=>({by,id,text}))}
const compact=t.brief()
const audit={rawBytes:Buffer.byteLength(JSON.stringify(raw)),briefBytes:Buffer.byteLength(JSON.stringify(compact)),
  exposedOldClaim:JSON.stringify(raw).includes('practice knight forks'),
  explicitLatest:compact.report,
  supportingSource:compact.ids,
  selectedPlan:t.prepare().kind}
assert.equal(audit.selectedPlan,'escape')
assert.deepEqual(audit.supportingSource,['s3'])
assert(!JSON.stringify(compact).includes('fork'))
console.log(JSON.stringify(audit))
if (process.argv.includes('--show')) console.log(JSON.stringify({raw,compact},null,2))
