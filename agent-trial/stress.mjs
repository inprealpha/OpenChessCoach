import {readFileSync} from 'node:fs'
import {simple,conservative} from './rules.mjs'
import {write} from './board.mjs'
const data=JSON.parse(readFileSync('adversarial.json')).map(([q,intended])=>({q,intended,rule:simple(q),conservative:conservative(q)}))
function run(key){
 const tasks=data.filter(e=>e.intended!=='clarify'),unsupported=data.filter(e=>e.intended==='clarify')
 return {n:tasks.length,correct:tasks.filter(e=>e[key]===e.intended).length,wrong:tasks.filter(e=>e[key]!==e.intended&&e[key]!=='clarify').length,abstained:tasks.filter(e=>e[key]==='clarify').length,unsupported:unsupported.length,falseAccepts:unsupported.filter(e=>e[key]!=='clarify').length,pairsBothRight:Array.from({length:9},(_,i)=>[data[2*i],data[2*i+1]]).filter(pair=>pair.every(e=>e[key]===e.intended)).length}
}
const result={scope:'Deliberately adversarial authored examples created after inspecting frozen rules. No estimate of natural usage or model ability.',simple:run('rule'),conservative:run('conservative')}
console.log(result)
write('stress.json',{...result,data})
