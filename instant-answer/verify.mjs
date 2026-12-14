// Exercise the production grader on every reachable line without a live Engine.
// Compare archived live matches by exact history suffix and move restriction.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { engineProfile } from './profile.mjs';
import { source, submissions } from './positions.mjs';
import { prepareExamples } from './example-session.ts';

const [checkout, fixture = 'readings.json.gz', ...traceNames] = process.argv.slice(2);
const root = resolve(checkout);
const read = path => JSON.parse(gunzipSync(readFileSync(path)));
const book = read(fixture);
const digest = engineProfile(root);
assert.equal(digest,book.digest);
const { counterplaySession, counterplayExample, checkCounterplay, checkRepair } = await source(root,'shared/src/counterplay.ts');
const { checkedCounterplayFeedback } = await source(root,'shared/src/counterplay-feedback.ts');
const { CHECK_NODES } = await source(root,'shared/src/counterplay-search.ts');
assert.equal(book.nodes,CHECK_NODES);
const make = prepareExamples(counterplaySession,digest,book);
function local(name) {
  return make(name, () => { throw new Error('uncovered line for ' + name); });
}
const summary = await submissions(root,local);
const readings = Object.values(book.cards).reduce((n,c)=>n+c.positions.reduce((m,p)=>m+p[2].length,0),0);
console.log(JSON.stringify({ ...summary, readings },null,2));
const traces = traceNames.map(read);
const cold = traces.flatMap(trace=>trace.output).find(out=>out.mode==='cold');
const index = new Map();
for (const {name,calls} of cold?.records ?? []) {
  for (const [path,force,...entry] of calls) index.set(JSON.stringify([name,path,force]),entry);
}
const equal = (a,b) => JSON.stringify(a)===JSON.stringify(b);
for (const trace of traces) {
  assert.equal(trace.digest, digest);
  assert(trace.isolated);
  if (trace.coverage) {
    assert.deepEqual(trace.coverage.cards,summary.cards);
    assert.equal(trace.coverage.resultsSha256,summary.resultsSha256);
    if (trace.output.length === 1) assert.equal(trace.workers + trace.assets.length,0);
    console.log(trace.name,'all local',trace.coverage.timed);
  }
  for (const { mode, records, starts } of trace.output) {
    let same = 0, total = 0, signatures = 0, checks = 0, verdicts = 0;
    let comparable = 0, samePV = 0;
    assert.equal(trace.trials.length,records.length);
    for (const [i, {name,q,r,proof,repair,feedback,calls}] of records.entries()) {
      const card = counterplayExample(name);
      const trial = trace.trials[i];
      assert.deepEqual([name,q,r],[trial[0],trial[1] ?? card.stop,trial[2] ?? card.reply]);
      const localSession = local(name);
      const p = await checkCounterplay(card,q,r,localSession);
      let y = null, f = null;
      if (p.status==='accepted') {
        const chosen=trial[3] ?? (trial[1] ? p.repair : card.repair);
        y = await checkRepair(card,q,chosen,localSession);
        if (y.status==='accepted') f = await checkedCounterplayFeedback(card,q,r,chosen,localSession) ?? null;
      }
      if (p.status===proof.status && p.reason===proof.reason) verdicts++;
      if (equal([p,y,f],[proof,repair,feedback])) checks++;
      for (const [path, force, move, score, depth,pv] of calls) {
        const pos = book.cards[name].positions.find(([suffix])=>equal(suffix,path));
        const hit = pos?.[2].find(([forced,uci])=>(forced ? uci : null)===force);
        assert.equal(pv[0],move);
        total++;
        if (equal(hit,[!!force,move,score,depth])) signatures++;
        const baseline=index.get(JSON.stringify([name,path,force]));
        if (baseline) {
          comparable++;
          if (equal(baseline[1],score)) same++;
          if (equal(baseline,[move,score,depth,pv])) samePV++;
        }
      }
    }
    if (mode === 'book') assert.equal(starts.length + total,0);
    console.log(trace.name,trace.threads,mode,{ total,signatures,comparable,sameScore:same,samePV,verdicts,complete:checks,cases:records.length });
    if (mode !== 'neither') {
      assert.equal(signatures,total);
      assert.equal(checks,records.length);
      if (cold) assert.equal(samePV,total);
    }
  }
}
