// A deliberately small fixture exercises the ordinary Engine fallback too.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { engineProfile } from './profile.mjs';
import { source } from './positions.mjs';
import { prepareExamples } from './example-session.ts';

const [checkout, file='defaults.json.gz'] = process.argv.slice(2);
const root = resolve(checkout);
const digest = engineProfile(root);
const book = JSON.parse(gunzipSync(readFileSync(file)));
assert.equal(book.digest,digest);
const { counterplaySession, counterplayExample, checkCounterplay, checkRepair, attempt } = await source(root,'shared/src/counterplay.ts');
const { EngineCancelled } = await source(root,'shared/src/engine.ts');
const { INITIAL_FEN, playLine, otherSide, turnOf } = await source(root,'shared/src/chess.ts');
const { createNodeEngine } = await source(root,'backend/src/engine/node-engine.ts');
const guard = counterplayExample('guard');
const castle = counterplayExample('castle');
const prepare = prepareExamples(counterplaySession,digest,book);
const unused = () => { throw Error('unexpected live search'); };
const empty = async fen => ({fen,depth:0,lines:[]});
const proof = (card,session,signal) => checkCounterplay(card,card.stop,card.reply,session,signal);
for (const identity of [undefined,'changed']) {
  assert.equal((await proof(castle,prepareExamples(counterplaySession,identity,book)('castle',empty))).status,'uncertain');
}
assert.equal((await proof(castle,prepare('toString',empty))).status,'uncertain');
const history = [...guard.moves];
[history[2],history[6]] = [history[6],history[2]];
for (const other of [{...guard,moves:history},{...guard,startFen:INITIAL_FEN.replace('0 1','3 1')}]) {
  assert.equal(playLine(other.startFen,other.moves).at(-1).fenAfter,guard.fen);
  assert.equal((await proof(other,prepare('guard',empty))).status,'uncertain');
}
const session = prepare('castle',unused);
for (const context of [{moves:[]},{side:otherSide(castle.side)},{fen:INITIAL_FEN},{ply:1}]) {
  assert.equal((await proof({...castle,...context},session)).status,'uncertain');
}
assert.equal((await proof({...castle,repair:castle.plan},session)).repair,castle.repair);
assert.equal((await checkRepair(castle,castle.stop,castle.plan,session)).reason,'still-costly');
assert.equal((await checkCounterplay(castle,castle.stop,'d5c8',session)).reason,'illegal');
const cycle=['g1f3','g8f6','f3g1','f6g8'];
const moves=[...cycle,...cycle.slice(0,3)];
const fen=playLine(INITIAL_FEN,moves).at(-1).fenAfter;
const draw={...castle,fen,moves,side:otherSide(turnOf(fen)),ply:moves.length+2,plan:'e2e4'};
assert.equal((await checkCounterplay(draw,'f6g8','e7e5',session)).reason,'ended');
const initial=attempt(castle,castle.stop).root;
const search=prepare('castle',empty).search();
assert.notEqual((await search(initial,book.nodes)).cp,(await search(initial,book.nodes,castle.stop)).cp);
assert.equal(await search(initial,6000),undefined);
assert.equal(await search(initial,book.nodes,castle.keep),undefined);
const localAbort=new AbortController();
const pending=proof(castle,prepare('castle',unused),localAbort.signal);
localAbort.abort();
await assert.rejects(pending,EngineCancelled);
await assert.rejects(proof(castle,session,localAbort.signal),EngineCancelled);
const engine = await createNodeEngine(1);
const abort=new AbortController();
let requests=0;
const alternate=prepare('castle',async (fen,options) => {
  if (++requests===1) {
    assert.equal(options.signal,abort.signal);
    abort.abort();
    return empty(fen);
  }
  if (requests===2) throw Error('worker gone');
  if (requests===3) return empty(INITIAL_FEN);
  return engine.analyse(fen,options);
});
const repair = signal => checkRepair(castle,castle.stop,'c4b3',alternate,signal);
await assert.rejects(repair(abort.signal),EngineCancelled);
await assert.rejects(repair(),/worker gone/);
assert.equal((await repair()).status,'uncertain');
assert.equal((await repair()).status,'accepted');
assert.equal((await repair()).status,'accepted');
assert.equal(requests,4);
let calls=0;
const heldOut=prepare('guard',(fen,options)=>{calls++; return engine.analyse(fen,options);});
const fresh = s=>checkCounterplay(guard,'d3d4','d4c5',s);
const answer = await fresh(heldOut);
assert.equal(answer.status,'accepted');
assert.equal(answer.repair,'e5d4');
assert.deepEqual(await fresh(heldOut),answer);
assert.deepEqual(await fresh(counterplaySession((fen,o)=>engine.analyse(fen,o))),answer);
assert.equal(calls,6);
console.log('Passed identity, history, transposition, context, restriction, budget, repetition, abort, retry and live alternatives.');
