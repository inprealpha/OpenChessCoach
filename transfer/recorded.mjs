// Match each analysis request to a stored result without distributing game archives.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {gunzipSync} from 'node:zlib'

const ledger=JSON.parse(gunzipSync(fs.readFileSync(new URL('./searches.json.gz',import.meta.url))))
export function recorded(){
  let calls=0
  const seen=new Set()
  async function analyse(fen,opts){
    const key=JSON.stringify([fen,opts.history,opts.nodes,opts.searchMoves,...(opts.multiPv===1?[]:[opts.multiPv])])
    const hash=createHash('sha256').update(key).digest('hex')
    assert.ok(ledger[hash],'No observation for request '+hash+'. Check the checkout and the game grades.')
    const lines=ledger[hash].map(([depth,score,pv])=>({depth,score,pv}))
    calls++
    seen.add(hash)
    return {fen,depth:lines[0].depth,lines}
  }
  return {analyse,close:()=>console.log(calls,'recorded calls for',seen.size,'distinct searches.')}
}
