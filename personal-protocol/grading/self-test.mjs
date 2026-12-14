import { readFileSync } from 'node:fs'
import { score } from './score.mjs'
import { strict as assert } from 'node:assert'
const key=JSON.parse(readFileSync(new URL('./key.json',import.meta.url)))
const make=(id,k)=>({id,call:k===null?null:{line:k==='take'?['Bxf7+','Rxf7']:['Bxf7+'],test:k}})
const refs=Object.entries(key).map(([id,k])=>make(id,k))
const full=score(refs)
assert.equal(full.exact,18)
assert.equal(full.macro,1)
assert.equal(score(refs.map(r=>make(r.id,null))).exact,6)
const wrong=structuredClone(refs)
wrong.find(x=>x.id==='04').call.line=['Bxf7+']
assert.equal(score(wrong).wrongBoard,1)
assert.equal(score([...refs,refs[0]]).exact,17)
assert.equal(score(refs.slice(1)).invalid,1)
assert.equal(score([...refs,{id:'x',call:null}]).validFormat,false)
const q=readFileSync(new URL('../blind/worksheet.md',import.meta.url),'utf8')
const ids=[...q.matchAll(/^\| (\d\d) \|/gm)].map(m=>m[1])
assert.deepEqual(ids.sort(),Object.keys(key).sort())
console.log('18-case scorer self-check passed. No model invoked.')
