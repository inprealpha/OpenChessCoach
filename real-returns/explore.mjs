import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const [project, archive] = process.argv.slice(2);
if (!project || !archive) throw Error('Supply project root and January 2013 archive.');
const sha = data => createHash('sha256').update(data).digest('hex');
const source = name => resolve(join(project, 'packages', name));
const use = name => import(pathToFileURL(source(name)));
const positions = 'web/src/reasoning/positions.ts';
const inputs = {
  protocol: sha(readFileSync(new URL('PROTOCOL.md', import.meta.url))),
  archive: sha(readFileSync(archive)),
  positions: sha(readFileSync(source(positions))),
  lock: sha(readFileSync(join(project,'package-lock.json'))),
  node: process.version,
  engine: { depth: 10, multiPv: 5 },
};
assert.equal(inputs.protocol, '36e8b58a1228e7c4911ba5ac6d198be5a89cdbacae9ba11ba51377e137614e33');
assert.equal(inputs.archive, 'aa40b3671fa3cf1072eb182892cd90b0e1e003a4a5943492f64b77e7f3fd1635');
const { matchInGame, questionsFor, assess } = await use(positions);
const { INITIAL_FEN, playSan, legalMoves, playUci, outcomeOfLine, positionKey } = await use('shared/src/chess.ts');
const { candidatesFrom } = await use('shared/src/analysis.ts');
const { createNodeEngine } = await use('backend/src/engine/node-engine.ts');
const audit = { archiveRows:0, keptGames:0, duplicateSites:0, tiedPlayerStarts:0,
  uniquePlayers:0, sampledPlayers:0, completeWindows:0, invalidPlayerGames:0,
  checkSeedsConfirmed:0, firstCapture:0, engineQueries:0, engineSameAsRecorded:0,
  engineTakeOffered:0, engineTakeSameAsRecorded:0, matcherCalls:0 };
const byPlayer = new Map(), sites = new Set();

function collect(h, moves) {
  audit.archiveRows++;
  if (sites.has(h.Site)) { audit.duplicateSites++; return; }
  sites.add(h.Site);
  const a=h.White.toLowerCase(), b=h.Black.toLowerCase();
  if (!/^Rated (Blitz|Bullet|Classical) /.test(h.Event) ||
      !['1-0','0-1','1/2-1/2'].includes(h.Result) || !/^1\.\s+\S/.test(moves) ||
      !a || !b || a===b || [a,b].some(p=>['?','anonymous','-'].includes(p))) return;
  const date=h.UTCDate, stamp=date+' '+h.UTCTime;
  assert(/^\d{4}\.\d{2}\.\d{2} \d{2}:\d{2}:\d{2}$/.test(stamp));
  audit.keptGames++;
  for(const [p,side,rating] of [[a,'white',h.WhiteElo],[b,'black',h.BlackElo]]) {
    if (!byPlayer.has(p)) byPlayer.set(p, []);
    byPlayer.get(p).push({side, rating:Number(rating), date, stamp, moves});
  }
}

const proc=spawn('zstd',['-qdc',archive],{stdio:['ignore','pipe','inherit']});
const done=once(proc,'close');
let headers={}, body=[];
function flush() {
  if(headers.Site) collect(headers,body.join(' '));
  headers={}; body=[];
}
for await (const line of createInterface({input:proc.stdout,crlfDelay:Infinity})) {
  if (line.startsWith('[Event ')) flush();
  const m=/^\[(\w+) "(.*)"\]$/.exec(line);
  if (m) headers[m[1]]=m[2];
  else if (line.trim()) body.push(line.trim());
}
flush();
assert.equal((await done)[0],0);
assert.equal(audit.archiveRows,121332);
const windows=[];
for (const [player,games] of byPlayer) {
  games.sort((a,b)=>a.stamp<b.stamp?-1:a.stamp>b.stamp?1:0);
  const ordered=games.filter((g,i)=>g.stamp!==games[i-1]?.stamp && g.stamp!==games[i+1]?.stamp);
  audit.tiedPlayerStarts+=games.length-ordered.length;
  if(ordered.length) windows.push({order:sha(player), games:ordered.slice(0,6)});
}
byPlayer.clear(); sites.clear();
audit.uniquePlayers=windows.length;
windows.sort((a,b)=>a.order<b.order?-1:1);
const sample=windows.slice(0,2048);
assert.equal(sample.length,2048);
windows.length=0;

function decode(game) {
  const words=game.moves.replace(/\{[^}]*\}/g,' ').replace(/\d+\.+/g,' ')
    .replace(/\$\d+|[!?]/g,'').trim().split(/\s+/).filter(w=>!['1-0','0-1','1/2-1/2','*'].includes(w));
  let fen=INITIAL_FEN, line=[];
  for (const san of words) {
    const move=playSan(fen,san);
    if (!move) {audit.invalidPlayerGames++; return []; }
    line.push({...move, ply:line.length+1, side:line.length%2?'black':'white', candidates:[]});
    fen=move.fenAfter;
  }
  return line;
}

function match(line,side,q) {
  audit.matcherCalls++;
  const found=matchInGame(line,side,q,0);
  if (!found) return;
  const {ply,initial:p}=found;
  assert.equal(p.question,q);
  assert.equal(line[ply-1].side,side);
  assert.equal(p.side===side,q==='take');
  assert.equal(p.last.fenAfter,line[ply-1+(q==='take'?1:0)].fenAfter);
  return found;
}

function details(p,game) {
  const legal=legalMoves(p.fen);
  const yes=p.witnesses.length>0;
  const correct=yes?p.witnesses.map(w=>w.uci):['none'];
  const positives=p.witnesses.length;
  assert(legal.length>0 && positives<=legal.length);
  assert.equal(assess(p,'none').correct,!yes);
  assert(assess(p,correct[0]).correct);
  return {p, yes, correct, key:positionKey(p.fen), side:game.side, date:game.date,
    firstLegal:assess(p,legal[0]).correct, anyLegal:positives===legal.length,
    selective:yes && positives<legal.length, forced:legal.length===1,
    randomLegal:positives/legal.length};
}

const engine=await createNodeEngine(1);
const cache=new Map();
async function captureSeed(line, game) {
  const m=line.find(x=>x.side===game.side && x.san.includes('x'));
  if (!m) return;
  audit.firstCapture++;
  const following=line[m.ply];
  const history=line.slice(0,m.ply);
  if(!following || history.some((_,i)=>outcomeOfLine(INITIAL_FEN,history.slice(0,i+1)))) return;
  audit.engineQueries++;
  if(!cache.has(m.fenAfter)) cache.set(m.fenAfter,await engine.analyse(m.fenAfter,inputs.engine));
  const a=cache.get(m.fenAfter);
  assert(a.depth>=inputs.engine.depth);
  const candidates=candidatesFrom(a);
  assert(candidates.length>0);
  // The Review reorders automatic draws. Verify that no candidate needs that adjustment.
  for (const c of candidates) {
    const after=playUci(m.fenAfter,c.uci);
    const end=outcomeOfLine(INITIAL_FEN,[...history,after]);
    assert(!end || end.winner);
  }
  following.candidates=candidates;
  const same=following.uci===candidates[0].uci;
  audit.engineSameAsRecorded+=Number(same);
  const p=questionsFor(line,m.ply).prompts.find(p=>p.question==='take');
  if(!p) return;
  assert.equal(p.last.uci,candidates[0].uci);
  audit.engineTakeOffered++;
  audit.engineTakeSameAsRecorded+=Number(same);
  return details(p,game);
}

// The data and seed functions above reproduce the locked script without editing it.
const fixedBytes=readFileSync(new URL('aggregate.json',import.meta.url));
assert.equal(sha(fixedBytes),'3398ae40aaaada7b1b5f993a78bab6ed658654c498e99907ab11cc1e683a4774');
const fixed=JSON.parse(fixedBytes);
assert.deepEqual(inputs,fixed.inputs);
inputs.locked=sha(fixedBytes);
inputs.exploratory=sha(readFileSync(new URL('EXPLORATORY.md',import.meta.url)));
assert.equal(inputs.exploratory,'c13be11a60a6601d9ad1a919849e984c726364e9c2ed8105a3c40aebb949bf47');

function eligible(line,g,q) {
  const first=match(line,g.side,q);
  if(!first) return [];
  const offers=[first];
  for (const m of line) {
    if(m.ply<=first.ply || m.side!==g.side) continue;
    if(q==='take'?!line[m.ply]?.san.includes('x'):!m.san.endsWith('+')) continue;
    const found=matchInGame(line,g.side,q,m.ply);
    audit.matcherCalls++;
    assert(found);
    if(found.ply===m.ply) offers.push(found);
    else assert.equal(found.ply,first.ply);
  }
  return offers.map(({ply,initial:p})=>({
    ...details(p,g), ply, n:legalMoves(p.fen).length, k:p.witnesses.length
  }));
}
function blindIndices(metadata) {
  const idx=metadata.map((_,i)=>i), pick=x=>x[0]??0;
  const choices=idx.filter(i=>metadata[i].n>=2);
  const late=idx.filter(i=>metadata[i].ply>20);
  const both=choices.filter(i=>metadata[i].ply>20);
  return {
    first:[0], uniform:idx, afterTen:[pick(late)], choices:[pick(choices)],
    both:[both[0]??pick(choices)],
    fewest:[pick([...choices].sort((i,j)=>metadata[i].n-metadata[j].n))],
    most:[pick([...choices].sort((i,j)=>metadata[j].n-metadata[i].n))],
  };
}
function selections(offers,s) {
  const indices=blindIndices(offers.map(({ply,n})=>({ply,n})));
  // These diagnostics are outside the blind selector and never feed back into it.
  indices.multipleWitnesses=[Math.max(0,offers.findIndex(o=>o.k>=2))];
  indices.oracle=[Math.max(0,offers.findIndex(o=>o.yes!==s.yes))];
  return Object.fromEntries(Object.entries(indices).map(([k,ids])=>[k,ids.map(i=>offers[i])]));
}
const methods=['first','uniform','afterTen','choices','both','fewest','most','multipleWitnesses','oracle'];
const questions=['other','exceptKing','stay','take'];
function policyTotals() {
  return { changedPick:0, firstFlip:0, firstGain:0, firstLoss:0, anyFlip:0, anyGain:0, anyLoss:0,
    firstSamePosition:0, firstNone:0, firstForced:0, firstEveryLegalWorks:0, firstSelective:0,
    firstNonForcedNonUniversal:0, firstLegalCorrect:0, randomLegalCorrect:0,
    firstCopyAnswer:0, firstNoNo:0, firstNoYes:0, firstYesNo:0, firstYesYes:0,
    firstCommonCorrect:0, firstCommonUci:0, firstBothPolaritiesSelectivePositive:0,
    allFutureNo:0, allFutureYes:0, mixedFuture:0};
}
function bucket() {
  return {players:0, seeds:0, noReturn:0, returned:0, firstHasChoiceOfPly:0, firstHasBothPolarities:0,
    firstEligiblePlies:0, matchedGames:0, eligiblePlies:0, anyChoiceOfPly:0,
    strategies:Object.fromEntries(methods.map(m=>[m,policyTotals()]))};
}
const report=Object.fromEntries(questions.map(q=>[q,bucket()]));
const avg=(a,fn)=>a.reduce((acc,x)=>acc+Number(fn(x)),0)/a.length;
const prod=(a,fn)=>a.reduce((acc,x)=>acc*fn(x),1);

function count(r,s,all) {
  r.players++;
  if(!s) return;
  r.seeds++;
  const offered=all.filter(pool=>pool.length);
  if(!offered.length) {r.noReturn++;return;}
  r.returned++;
  r.matchedGames+=offered.length;
  r.eligiblePlies+=offered.reduce((n,p)=>n+p.length,0);
  r.firstEligiblePlies+=offered[0].length;
  r.firstHasChoiceOfPly+=Number(offered[0].length>=2);
  r.anyChoiceOfPly+=Number(offered.some(o=>o.length>=2));
  r.firstHasBothPolarities+=Number(offered[0].some(o=>o.yes!==offered[0][0].yes));
  const rankings=offered.map(pool=>selections(pool,s));
  const baseFirst=offered[0][0].yes!==s.yes;
  const baseAny=offered.some(pool=>pool[0].yes!==s.yes);
  for(const policy of methods) {
    const t=r.strategies[policy];
    const window=rankings.map(r=>r[policy]), first=window[0];
    const flip=avg(first,o=>o.yes!==s.yes);
    const any=1-prod(window,p=>avg(p,o=>o.yes===s.yes));
    t.firstFlip+=flip; t.anyFlip+=any;
    t.firstGain+=baseFirst?0:flip; t.firstLoss+=baseFirst?1-flip:0;
    t.anyGain+=baseAny?0:any; t.anyLoss+=baseAny?1-any:0;
    t.changedPick+=avg(first,o=>o.ply!==offered[0][0].ply);
    t.firstSamePosition+=avg(first,o=>o.key===s.key);
    t.firstNone+=avg(first,o=>!o.yes);
    t.firstForced+=avg(first,o=>o.forced);
    t.firstEveryLegalWorks+=avg(first,o=>o.anyLegal);
    t.firstSelective+=avg(first,o=>o.selective);
    t.firstNonForcedNonUniversal+=avg(first,o=>!o.forced && !o.anyLegal);
    t.firstLegalCorrect+=avg(first,o=>o.firstLegal);
    t.randomLegalCorrect+=avg(first,o=>o.randomLegal);
    t.firstCopyAnswer+=avg(first,o=>o.correct.includes(s.correct[0]));
    t.firstNoNo+=avg(first,o=>!s.yes && !o.yes);
    t.firstNoYes+=avg(first,o=>!s.yes && o.yes);
    t.firstYesNo+=avg(first,o=>s.yes && !o.yes);
    t.firstYesYes+=avg(first,o=>s.yes && o.yes);
    t.firstCommonCorrect+=avg(first,o=>o.correct.some(a=>s.correct.includes(a)));
    t.firstCommonUci+=avg(first,o=>o.yes && o.correct.some(a=>s.correct.includes(a)));
    t.firstBothPolaritiesSelectivePositive+=avg(first,o=>o.yes!==s.yes && (s.selective||o.selective));
    const no=prod(window,p=>avg(p,o=>!o.yes));
    const yes=prod(window,p=>avg(p,o=>o.yes));
    t.allFutureNo+=no; t.allFutureYes+=yes; t.mixedFuture+=1-no-yes;
  }
}

for(const [idx,{games}] of sample.entries()) {
  if(games.length!==6) continue;
  audit.sampledPlayers++;
  audit.completeWindows++;
  const [game,...rest]=games;
  const line=decode(game), seeds={};
  const tested=idx<512?questions:questions.slice(0,3);
  for(const q of tested) {
    if(q==='take') {seeds[q]=await captureSeed(line,game);continue;}
    const first=match(line,game.side,q);
    if(!first) continue;
    const p=questionsFor(line,first.ply).prompts.find(x=>x.question===q);
    assert(p && p.fen===first.initial.fen);
    audit.checkSeedsConfirmed++;
    seeds[q]=details(p,game);
  }
  const rows=rest.map(g=>{
    const line=decode(g), row={};
    for(const q of tested) row[q]=seeds[q]?eligible(line,g,q):[];
    assert.equal(row.other.length,row.exceptKing.length);
    return row;
  });
  for(const q of tested) count(report[q],seeds[q],rows.map(g=>g[q]));
  if(audit.sampledPlayers%200===0) console.error('Checked',audit.sampledPlayers,'complete windows');
}
engine.dispose();
const same=(a,b)=>assert(Math.abs(a-b)<1e-5);
for(const [q,r] of Object.entries(report)) {
  const b=fixed.groups[q].complete;
  assert.equal(r.players,b.players);
  assert.equal(r.seeds,b.anchors);
  assert.equal(r.returned,b.playersReturning);
  assert.equal(r.returned+r.noReturn,r.seeds);
  assert.equal(r.matchedGames,b.matchedGames);
  const first=r.strategies.first, oracle=r.strategies.oracle;
  assert.equal(first.firstFlip,b.playersReturning-b.first.copyExistence);
  assert.equal(first.firstSelective,b.first.selective);
  assert.equal(first.firstForced,b.first.forced);
  assert.equal(first.firstEveryLegalWorks,b.first.everyLegalWorks);
  assert.equal(first.firstCopyAnswer,b.first.copySeedAnswer);
  assert.equal(first.firstLegalCorrect,b.first.firstLegal);
  assert.equal(first.anyFlip,b.anyFlip);
  for(const t of Object.values(r.strategies)) {
    same(t.firstFlip,first.firstFlip+t.firstGain-t.firstLoss);
    same(t.anyFlip,first.anyFlip+t.anyGain-t.anyLoss);
    same(t.firstFlip,t.firstYesNo+t.firstNoYes);
    same(t.firstNone+t.firstSelective+t.firstEveryLegalWorks,r.returned);
    same(t.allFutureYes+t.allFutureNo+t.mixedFuture,r.returned);
    assert(t.firstFlip<=oracle.firstFlip+1e-8 && t.anyFlip<=oracle.anyFlip+1e-8);
    assert(t.anyFlip+1e-8>=t.firstFlip);
    for(const key of Object.keys(t)) t[key]=Number(t[key].toFixed(6));
  }
  assert.equal(oracle.firstLoss,0);
  assert.equal(oracle.anyLoss,0);
  assert(oracle.firstGain<=r.firstHasBothPolarities);
}
assert.equal(inputs.positions,sha(readFileSync(source(positions))));
console.log(JSON.stringify({inputs,audit,report},null,2));
