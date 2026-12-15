// Recompute the display comparison from the public, position-free score arrays.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [project, file, list] = process.argv.slice(2);
assert(project && file, 'Supply OpenChessCoach checkout and scores.json');
const grader = resolve(project, 'packages/shared/src/grader.ts');
assert.equal(createHash('sha256').update(readFileSync(grader)).digest('hex'),
  '666b1cc7369dd7cbd4f11f34d1df97e08b620df3adcc072fc2c8051b1b1151e0');
const {gradeMove, isBadGrade, isSoundGrade} = await import(pathToFileURL(grader));
const {audit, blocks, rows, budgets, chess, stockfish} = JSON.parse(readFileSync(file));
assert.deepEqual(budgets,[2048,16384,65536]);
assert.equal(chess,'1.11.2');
const score = x => {
  if (Number.isInteger(x) && Math.abs(x)<100000) return {cp:x};
  assert.match(x,/^M-?[1-9][0-9]*$/);
  return {mate:Number(x.slice(1))};
};
const value = v => v.cp ?? (Math.sign(v.mate)*1e6-v.mate);
const cp = v => v.cp ?? Math.sign(v.mate)*10000;
const highest = vs => vs.reduce((index,v,i) => value(v)>value(vs[index]) ? i : index,0);
const asNumber = flag => Number(Boolean(flag));

const rankings = new Map();
let cache;
const methods=['first','game','cheap','maia','search'];
if (list) {
  const {depth,unique,changed,output} = JSON.parse(readFileSync(list));
  assert([10,14].includes(depth) && unique>0 && unique<=output.length);
  cache={depth,unique,changed,missing:0,unlisted:0,hits:[0,0,0,0,0]};
  for (const [idx,rank,chosen] of output) {
    const row=rows[idx];
    assert(row && row[1].length>1 && !rankings.has(idx));
    assert(Number.isInteger(rank) && Number.isInteger(chosen) && rank>=-1 && rank<5);
    if (rank<0) {
      assert.equal(chosen,-1);
      if (row[2]===-2) cache.missing++;
      else cache.unlisted++;
    } else {
      assert(chosen>=0 && chosen<row[1].length && row[2]!==-2);
      assert(rank<=row[8].length-row[1].length);
      cache.hits[rank]++;
    }
    rankings.set(idx,[rank,chosen]);
  }
  methods.push('top','listed');
}
function analyze(row,idx) {
  const [block,captures,played,cheap,maia,mates,...scores] = row;
  const n = captures.length, total = scores[0].length;
  assert([0,1].includes(block) && n>0 && n<=total);
  assert(captures.every(v=>[0,1].includes(v)));
  assert(scores.length===3 && scores.every(s=>s.length===total));
  assert([cheap,maia].every(i=>Number.isInteger(i) && i>=0 && i<n));
  assert(Number.isInteger(played) && played>=-2 && played<n && (played!==-1 || total>n));
  assert(captures[cheap]===Math.max(...captures));
  const picks = {first:0, game:Math.max(0,played), cheap, maia,
    search:highest(scores[0].slice(0,n).map(score))};
  if (list) {
    assert.equal(rankings.has(idx), n>1);
    const [rank,chosen]=rankings.get(idx)??[-1,-1];
    picks.top=rank===0?chosen:0;
    picks.listed=Math.max(0,chosen);
  }
  const at = scores.map(list => {
    const options=list.map(score);
    assert.deepEqual(mates,options.flatMap((s,i)=>s.mate===1 ? [i] : []));
    const top=highest(options);
    const bestWitness=highest(options.slice(0,n));
    const grades=options.slice(0,n).map((v,i)=>gradeMove({best:options[top],
      played:v, isTopMove:i===top, givesMate:mates.includes(i)}).grade);
    const bad=grades.map(isBadGrade), sound=grades.map(isSoundGrade);
    assert.equal(bad.every(Boolean),bad[bestWitness]);
    const canHold=cp(options[bestWitness])>=-50;
    return {grades,bad,sound,unavoidable:bad[bestWitness], canHold,
      onlyKingHolds:cp(options[top])>=-50 && cp(options[bestWitness])<=-200,
      loss:options.slice(0,n).map(s=>cp(s)<=-200 && canHold)};
  });
  return {block,n,total,captures,played,picks,at};
}

function display(set, i, which) {
  const out={changed:0,captures:0,sound:0,bad:0,unavoidable:0,preventable:0,
    soundInstead:0,loss:0,stableBad:0,stablePreventable:0,stableLoss:0,
    stoppedBad:0,addedBad:0,savedHold:0,lostHold:0};
  for(const r of set) {
    const a=r.at[i], j=r.picks[which], both=r.at.slice(1);
    out.changed+=asNumber(j!==0);
    out.captures+=r.captures[j];
    out.sound+=asNumber(a.sound[j]);
    out.bad+=asNumber(a.bad[j]);
    out.unavoidable+=asNumber(a.unavoidable);
    out.preventable+=asNumber(a.bad[j] && !a.unavoidable);
    out.soundInstead+=asNumber(a.bad[j] && a.sound.some(Boolean));
    out.loss+=asNumber(a.loss[j]);
    out.stableBad+=asNumber(both.every(b=>b.bad[j]));
    out.stablePreventable+=asNumber(both.every(b=>b.bad[j] && !b.unavoidable));
    out.stableLoss+=asNumber(both.every(b=>b.loss[j]));
    out.stoppedBad+=asNumber(a.bad[0] && !a.bad[j]);
    out.addedBad+=asNumber(!a.bad[0] && a.bad[j]);
    out.savedHold+=asNumber(a.loss[0] && !a.loss[j]);
    out.lostHold+=asNumber(!a.loss[0] && a.loss[j]);
  }
  assert.equal(out.bad,out.unavoidable+out.preventable);
  return out;
}

const round=x=>Math.round(x*1000)/1000;
function describe(set,i) {
  const uniform={};
  for(const key of ['bad','sound','loss']){
    uniform[key]=round(set.reduce((total,r)=>total+r.at[i][key].filter(Boolean).length/r.n,0));
  }
  const results=Object.fromEntries(methods.map(m=>[m,display(set,i,m)]));
  const first=results.first;
  for (const m of Object.values(results)) {
    assert.equal(m.bad,first.bad-m.stoppedBad+m.addedBad);
    assert.equal(m.loss,first.loss-m.savedHold+m.lostHold);
  }
  return {boards:set.length, onlyKingHolds:set.filter(r=>r.at[i].onlyKingHolds).length,
    uniform, ...results};
}

function compare(group) {
  const choice=group.filter(r=>r.n>=2);
  const groups={all:group,choice, playedKing:group.filter(r=>r.played===-1),
    playedWitness:group.filter(r=>r.played>=0), noReply:group.filter(r=>r.played===-2),
    firstCaptures:group.filter(r=>r.captures[0]), firstBlocks:group.filter(r=>!r.captures[0])};
  return Object.fromEntries(Object.entries(groups).map(([label,items])=>
    [label,Object.fromEntries([1,2].map(i=>[budgets[i],describe(items,i)]))]));
}

const cases=rows.map(analyze);
const groups=blocks.map((b,idx)=>{
  const group=cases.filter(r=>r.block===idx);
  assert.equal(group.length,b.positive);
  assert.equal(group.filter(r=>r.n>=2).length,b.choice);
  assert.equal(b.maiaCalls,b.choice);
  assert.equal(group.reduce((s,r)=>s+r.total,0),b.legalOnPositive);
  assert(b.drawn>=b.complete && b.complete>=b.anchors && b.anchors>=b.returns && b.returns>=b.positive);
  return compare(group);
});
const all=compare(cases);
const returns=blocks.reduce((s,b)=>s+b.returns,0);
const perThousand={};
for(const m of methods){
  const info=all.all[65536][m];
  perThousand[m]=Object.fromEntries(['bad','preventable','loss'].map(k=>[k,round(info[k]*1000/returns)]));
}
console.log(JSON.stringify({cache,audit,blocks,stockfish,budgets,returns,perThousand,groups,all}));
