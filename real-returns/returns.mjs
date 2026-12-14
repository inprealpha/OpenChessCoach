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

function empty() {
  return { players:0, anchors:0, anchorYes:0, nextGameObserved:0, nextGameMatched:0,
    laterGames:0, matchedGames:0, returnsOverFiveGames:[0,0,0,0,0,0],
    firstAtGame:[0,0,0,0,0], playersReturning:0, twoPlusReturns:0,
    laterDateObserved:0, laterDateMatched:0, laterDateFlipped:0,
    anyDifferentBoard:0, anyFlip:0, anySelective:0, flipAndSelective:0,
    multipleReturnsWithBothPolarities:0, commonCorrectAnswer:0,
    commonNone:0, commonUci:0, repeatedSeedAnswerAlways:0,
    first:{sameKey:0, sameSide:0, none:0, witness:0, yesYes:0, noYes:0, yesNo:0, noNo:0,
      copyExistence:0, copySeedAnswer:0, copyWitness:0, copiedUciLegal:0,
      firstLegal:0, everyLegalWorks:0, selective:0, forced:0, randomLegalExpectedCount:0}};
}

function tally(r,s,later) {
  r.players++;
  if(!s) return;
  r.anchors++;
  r.anchorYes+=Number(s.yes);
  r.nextGameObserved+=Number(!!later.length);
  r.nextGameMatched+=Number(!!later[0]?.hit);
  r.laterGames+=later.length;
  const hits=later.filter(x=>x.hit).map(x=>x.hit);
  r.matchedGames+=hits.length;
  r.returnsOverFiveGames[hits.length]++;
  r.laterDateObserved+=Number(later.some(x=>x.date>s.date));
  r.laterDateMatched+=Number(hits.some(x=>x.date>s.date));
  r.laterDateFlipped+=Number(hits.some(x=>x.date>s.date && x.yes!==s.yes));
  if(!hits.length) return;
  r.playersReturning++;
  r.twoPlusReturns+=Number(hits.length>=2);
  r.firstAtGame[later.findIndex(x=>x.hit)]++;
  const f=r.first, h=hits[0], a=s.correct[0];
  f.sameKey+=Number(h.key===s.key);
  f.sameSide+=Number(h.side===s.side);
  f.none+=Number(!h.yes); f.witness+=Number(h.yes);
  f[(s.yes?'yes':'no')+(h.yes?'Yes':'No')]++;
  f.copyExistence+=Number(h.yes===s.yes);
  f.copySeedAnswer+=Number(assess(h.p,a).correct);
  f.copyWitness+=Number(s.yes && h.correct.includes(a));
  f.copiedUciLegal+=Number(s.yes && !!playUci(h.p.fen,a));
  f.firstLegal+=Number(h.firstLegal);
  f.everyLegalWorks+=Number(h.anyLegal);
  f.selective+=Number(h.selective);
  f.forced+=Number(h.forced);
  f.randomLegalExpectedCount+=h.randomLegal;
  const flip=hits.some(x=>x.yes!==s.yes), selective=hits.some(x=>x.selective);
  const common=s.correct.filter(a=>hits.every(x=>x.correct.includes(a)));
  r.anyDifferentBoard+=Number(hits.some(x=>x.key!==s.key));
  r.anyFlip+=Number(flip);
  r.anySelective+=Number(selective);
  r.flipAndSelective+=Number(flip && selective);
  r.multipleReturnsWithBothPolarities+=Number(hits.some(x=>x.yes!==h.yes));
  r.commonCorrectAnswer+=Number(common.length>0);
  r.commonNone+=Number(common.includes('none'));
  r.commonUci+=Number(common.length>0 && !common.includes('none'));
  r.repeatedSeedAnswerAlways+=Number(common.includes(a));
}
const questions=['other','exceptKing','stay','take'];
const groups=Object.fromEntries(questions.map(q=>[q,{observed:empty(), complete:empty(),
  completeLower:empty(),completeHigher:empty()}]));
for(const [idx,{games}] of sample.entries()) {
  const [game,...rest]=games;
  audit.sampledPlayers++;
  audit.completeWindows+=Number(rest.length===5);
  const line=decode(game), seeds={};
  const tested=idx<512?questions:questions.slice(0,3);
  for (const q of tested) {
    if(q==='take') {seeds[q]=await captureSeed(line,game);continue;}
    const first=match(line,game.side,q);
    if(!first) continue;
    const p=questionsFor(line,first.ply).prompts.find(x=>x.question===q);
    assert(p && p.fen===first.initial.fen);
    audit.checkSeedsConfirmed++;
    seeds[q]=details(p,game);
  }
  assert.equal(!!seeds.other,!!seeds.exceptKing);
  const later=rest.map(g=>{
    const line=decode(g), row={date:g.date};
    for (const [q,s] of Object.entries(seeds)) {
      if(!s) continue;
      const found=match(line,g.side,q);
      if(found) row[q]=details(found.initial,g);
    }
    assert.equal(!!row.other,!!row.exceptKing);
    return row;
  });
  for(const q of tested) {
    const rows=later.map(x=>({hit:x[q],date:x.date}));
    const report=groups[q];
    tally(report.observed,seeds[q],rows);
    if(rest.length===5) {
      assert(Number.isFinite(game.rating));
      tally(report.complete,seeds[q],rows);
      tally(game.rating<1500?report.completeLower:report.completeHigher,seeds[q],rows);
    }
  }
  if((idx+1)%256===0) console.error('Processed',idx+1,'accounts',JSON.stringify(Object.fromEntries(
    questions.map(q=>{const r=groups[q].complete;return [q,[r.players,r.anchors,r.playersReturning,r.anyFlip]];}))));
}
engine.dispose();
for (const group of Object.values(groups)) for(const r of Object.values(group)) {
  const f=r.first;
  assert.equal(r.playersReturning,f.none+f.witness);
  assert.equal(r.playersReturning,f.yesYes+f.noYes+f.yesNo+f.noNo);
  assert.equal(r.playersReturning,r.firstAtGame.reduce((n,v)=>n+v,0));
  assert.equal(r.anchors,r.returnsOverFiveGames.reduce((n,v)=>n+v,0));
  assert.equal(f.witness,f.selective+f.everyLegalWorks);
  assert.equal(r.commonCorrectAnswer,r.commonNone+r.commonUci);
  assert(r.commonCorrectAnswer+r.anyFlip<=r.playersReturning);
  assert.equal(f.copySeedAnswer,f.noNo+f.copyWitness);
  assert(r.nextGameMatched<=r.nextGameObserved);
  f.randomLegalExpectedCount=Number(f.randomLegalExpectedCount.toFixed(6));
}
assert.equal(inputs.positions,sha(readFileSync(source(positions))));
console.log(JSON.stringify({inputs,audit,groups},null,2));
