/* Invokes a separately installed OpenChessCoach backend.
   Provide an input set and redirect standard output to a new file. */
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
const {OCC_REPO,OCC_MAIA} = process.env
const api = pathToFileURL(resolve(OCC_REPO,'packages/backend/src/tempting-moves/maia.ts'))
const {MaiaTemptingMoves}=await import(api.href)
const model=await readFile(OCC_MAIA)
if(createHash('sha256').update(model).digest('hex')!=='10ab0eeee51592dcf1593ccac0a8bd2d64d516e0191d384370ee74d129b472e9') throw Error('Unexpected model bytes')
const requests=JSON.parse(await readFile(process.argv[2],'utf8'))
const inference=await MaiaTemptingMoves.load(model,1)
const results=[]
try{
  for(const entry of requests){
    const d=await inference.suggest({moves:entry[1],startFen:entry[0],opponentRating:entry[2],rating:entry[2]})
    results.push(Object.fromEntries(d.probabilities.entries()))
  }
}finally{await inference.close()}
process.stdout.write(JSON.stringify(results))
