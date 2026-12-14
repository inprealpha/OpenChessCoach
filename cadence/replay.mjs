// Run with Node 24 against a local, dependency-installed application checkout.
// Four virtual arms vary only the amount of delay or deferral in the same scheduler.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
if(!process.argv[2]) throw Error('Usage: node replay.mjs /path/to/OpenChessCoach');
const appfile=(name)=>pathToFileURL(resolve(process.argv[2],name));
const root='packages/web/src/reply/';
const read=(name,sha)=>{
  const source=readFileSync(appfile(root+name),'utf8');
  assert.equal(createHash('sha256').update(source).digest('hex'),sha,'Use the pinned application revision. Changed file '+name);
  return source;
};
const source=read('practice.ts','057046d5d0dc6a93e8f3f5ca74dbe93f507b7a93759784ea8e1be3682366456d');
read('positions.ts','3350bdeaf09fde19359fa8847afce1c74a6d68a9f696f047764cf6ed71bcf0c0');
read('../lib/obstruction.ts','0e26d0ead2ab175172c5104fe85b5b157d3107a69ff2198b5fabaa379e2585d0');
read('positions.json','59d06338e9911e312db326c48a40b5e970fd4a2b3d60febacd909ae5ab8c07c3');
const position=appfile(root+'positions.ts');
const q=await import(position);
const {piecesOf}=await import(appfile('packages/shared/src/chess.ts'));
async function policy(key) {
  if(key==='current') return import(appfile(root+'practice.ts'));
  const start=source.indexOf('  if (same.length && earlier && earlier.elapsed');
  const end=source.indexOf('    return choose(same, false);',start);
  assert(start>0&&end>start);
  const earlier=source.slice(0,start)+'  if (same.length && earlier && earlier.elapsed >= day && prior === last - 1 && !entries[last]!.followUp) {\n'+source.slice(end);
  const variation=key==='previous'?earlier:key==='oneDay'?earlier.replace('const delay = 2 * day;', 'const delay = day;')
    :source.replace('same.length + 3 > other.length','same.length + '+key+' > other.length');
  assert.notEqual(variation,source);
  const js=stripTypeScriptTypes(variation.replace("'./positions.ts'",JSON.stringify(position.href)));
  return import('data:text/javascript;charset=utf-8,'+encodeURIComponent(js));
}
export const DAY=86400000, START=Date.UTC(2026,0,1,12);
const task=id=>q.openings.get(id).task;
const reload=r=>JSON.parse(JSON.stringify(r));
function miss(q) {
 if (q.first.result!=='mate') return {predicted:'yes',attempt:q.attack};
 const square=piecesOf(q.first.check.fenAfter).find(p=>p.color===q.side&&p.role==='king').square;
 return {predicted:'no',attempt:square+square[0]+(square[1]==='1'?'2':String(Number(square[1])-1))};
}
function attempt(p,id,style,at) {
 const ex=q.exercise(id), predicted=ex.first.result==='mate'?'yes':'no';
 const attempt=p.probeTarget(ex,predicted);
 const basis={at,predicted,attempt,after:false};
 if (style==='wrong')return {...basis,...miss(ex)};
 if (style==='unsure')return {at,predicted:'unsure',after:false};
 if (style==='see')return {at,predicted,after:false};
 if (style==='peek')return {...basis,after:true};
 return basis;
}
function step(p,input,time,style,practice='found',fixedHint,rand=()=>0.37,fullChecks=true) {
  const selected=p.offer(input,time,rand);if(!selected)return;
  const {id,followUp}=selected;
  const kind=task(id);
  const at=time+12000,hintedAt=at+26000;
  let record=p.expose(input,id,time,followUp);
  const source=input.entries.findLast(e=>task(e.id)===kind);
  const log={time,id,task:kind,followUp,sourceId:source?.id,sourceHint:source?.answer?.hint,style};
  if (fullChecks) {
   assert(!input.entries.some(e=>e.id===id));
   assert.equal(p.isFollowUp(record,time),followUp);
   if (followUp) {
      assert(source?.answer?.hint);assert(!source.followUp);
      assert(time-source.answer.hintedAt>=2*DAY);assert(time-source.answer.hintedAt<=21*DAY);
      assert(!p.firstResult(source.id,source.answer).demonstrated);
      assert(!p.isFollowUp(p.dismiss(record,source.id),time));
   }
  }
  if(style==='skip'||style==='delete')return {record:style==='delete'?p.dismiss(record,id):record,log};
  const answer=attempt(p,id,style,at);
  record=p.recordStep(record,id,{at,predicted:answer.predicted,after:answer.after});
  if(answer.attempt!==undefined)record=p.recordStep(record,id,answer);
  const suggested=p.suggestHint(record,at+1000);
  if(fullChecks && input.preference!=='auto')assert.equal(suggested,input.preference);
  const hint=fixedHint??suggested;
  if(practice!=='compare'){
    record=p.recordStep(record,id,{...answer,hint,hintedAt});
    if(practice)record=p.recordStep(record,id,{...answer,hint,hintedAt,practice});
  }
  if(fullChecks){record=p.readRecord(reload(record)); assert(record);assert.equal(!!p.priorHint(record,hintedAt),followUp);}
  return {record,log:{...log,suggested,hint,practice,demonstrated:p.firstResult(id,answer).demonstrated}};
}
function month(p,{style='wrong',practice='found',visits=1,days=30,spacing=DAY,preference='auto',rand=()=>0.37,jitter=()=>0,checks=true,gap=120000}={}) {
  let record={...p.startRecord(),preference},log=[];
  for(let d=0;d<days;d++){
    const wake=START+d*spacing+jitter(d);
    for(let visit=0;visit<(typeof visits==='number'?visits:visits(d));visit++){
      const when=wake+visit*gap;
      const selected=p.offer(record,when,()=>0);if(!selected) break;
      const kind=typeof style==='string'?style:style(d,visit,selected,record,log);
      const h=kind==='demoTurn'?'turn':kind==='demoPoint'?'point':undefined;
      const done=typeof practice==='string'?practice:practice(d,visit,selected,record,log);
      const out=step(p,record,when,h?'wrong':kind,done,h,rand,checks);
      record=out.record;log.push(out.log);
    }
  }
  const invitations=log.filter(x=>x.followUp);
  let run=0,streak=0,prev;
  for(const entry of log){run=prev===entry.task?run+1:1;streak=Math.max(streak,run);prev=entry.task;}
  const display=p.returns(record,START+days*spacing);
  const stats={seen:log.length,defence:log.filter(x=>x.task==='defence').length,streak,checks:invitations.length,point:invitations.filter(x=>x.sourceHint==='point').length,turn:invitations.filter(x=>x.sourceHint==='turn').length,turnDefault:log.filter(x=>!x.followUp&&x.hint==='turn').length};
  return {record,log,stats,display,tasks:log.map(x=>x.followUp?x.task.at(0).toUpperCase():x.task.at(0)).join(''),hints:log.map(x=>x.suggested?.at(0)??'_').join('')};
}
const rows=[];
for(const variant of ['previous','oneDay','current',5,8]){
  const p=await policy(variant);
  for(const perDay of [1,2,3,4,6,72]) {
    const sessions=month(p,{visits:perDay,checks:variant!=='oneDay'});
    const {record,stats}=sessions;
    const elapsed=record.entries.flatMap(({opened,id,followUp},i)=>{
      if(!followUp)return [];
      const before=record.entries.slice(0,i).findLast(entry=>task(entry.id)===task(id));
      assert(before?.answer?.hint && !before.followUp);
      return [opened-before.answer.hintedAt];
    });
    assert.equal(stats.checks,elapsed.length);
    rows.push({variant,perDay,seen:stats.seen,offered:stats.checks,atLeast48h:elapsed.filter(t=>t>=2*DAY).length,
      longestRun:stats.streak,secondCue:stats.turnDefault});
  }
}
const actual=await policy('current');
const mostlyRight=month(actual,{style:(_d,_i,selected)=>selected.followUp?'right':'wrong'});
const allMissed=month(actual);
assert.deepEqual(mostlyRight.log.map(x=>x.id),allMissed.log.map(x=>x.id));
assert.notEqual(mostlyRight.hints,allMissed.hints);
const sorted={unit:'One synthetic month per arm, misses on the first try and success after a hint',rows,
  sameBoardsDifferentAnswers:{ordinaryTurnHintsWhenChecksPassed:mostlyRight.stats.turnDefault,ordinaryTurnHintsWhenChecksMissed:allMissed.stats.turnDefault}};
if(process.argv.includes('--check')){
  assert.deepEqual(sorted,JSON.parse(readFileSync(new URL('counts.json',import.meta.url))));
  console.log('Matched all '+rows.length+' scheduling cases and the paired hint comparison.');
} else console.log(JSON.stringify(sorted,null,2));
