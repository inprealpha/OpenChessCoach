// Record only indices. A link to the game history is needed locally during replay.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const [root, linkedFile, depthText] = process.argv.slice(2);
const depth = Number(depthText);
assert([10,14].includes(depth));
const source = name => resolve(root,'packages',name);
const use = name => import(pathToFileURL(source(name)));
const sha = path => createHash('sha256').update(readFileSync(path)).digest('hex');
assert.equal(sha(new URL('REUSE.md',import.meta.url)),'5261c5a8e4128abee16a9378457aa1cb189a4343bf370cbf3d0b706d06d55ee6');
assert.equal(sha(source('shared/src/analysis.ts')),'a6ac8ce7f742e9211b78823744ce6ffffe9c024f897d03b2acdacf348049a997');
assert.equal(sha(source('backend/src/engine/node-engine.ts')),'36f714c4c819e0ccddff12485729583ef411d1cbdecc6ae676ede8dd7d249123');
const { gradeFromAnalyses, candidatesFrom } = await use('shared/src/analysis.ts');
const { INITIAL_FEN, playLine } = await use('shared/src/chess.ts');
const { createNodeEngine } = await use('backend/src/engine/node-engine.ts');
const test = process.argv[5] ? await (await import('./experience.mjs')).testApp(process.argv[5]) : null;
const engine = await createNodeEngine(1);
const cache=new Map();
const output=[];
const rows=JSON.parse(readFileSync(linkedFile));
let changed=0;
for (const [idx,row] of rows) {
  assert(row.witness.length>1);
  if (!row.actual) {
    test?.verify(row, [], -1);
    output.push([idx,-1,-1]);
    continue;
  }
  const moves=playLine(INITIAL_FEN,row.moves);
  assert.equal(moves.length,row.moves.length);
  const fen=moves.at(-1).fenAfter;
  if(!cache.has(fen)) {
    const analysis=await engine.analyse(fen,{depth,multiPv:5});
    assert(analysis.depth>=depth);
    cache.set(fen,analysis);
    if(cache.size%100===0) console.error(depth,cache.size,'analyses');
  }
  const before=cache.get(fen), raw=candidatesFrom(before);
  assert(raw.length && raw.length<=5 && raw.every(c=>row.allowed.includes(c.uci)));
  // The ordering of before's candidates only needs the game so far.
  // Supply a listed move to avoid analysing the position after the actual reply.
  const ranked=gradeFromAnalyses(moves.length+1,raw[0].uci,before,undefined,{startFen:INITIAL_FEN,moves}).candidates;
  if(ranked.some((c,i)=>c.uci!==raw[i].uci)) changed++;
  const rank=ranked.findIndex(c=>row.witness.includes(c.uci));
  const chosen=rank<0 ? -1 : row.witness.indexOf(ranked[rank].uci);
  test?.verify(row, ranked, chosen);
  output.push([idx,rank,chosen]);
}
engine.dispose();
if (test) console.error('Checked app',JSON.stringify(test.totals));
console.log(JSON.stringify({depth,unique:cache.size,changed,output}));
