// Post hoc, king-stays only. The shared sampling functions are reproduced verbatim.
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
const { piecesOf } = await use('shared/src/chess.ts');
const audit = { archiveRows:0, keptGames:0, duplicateSites:0, tiedPlayerStarts:0,
  uniquePlayers:0, sampledPlayers:0, completeWindows:0, invalidPlayerGames:0,
  checkSeedsConfirmed:0, matcherCalls:0 };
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
const previous=readFileSync(new URL('exploratory.json',import.meta.url));
inputs.previous=sha(previous);
assert.equal(inputs.previous,'e78c2aee1adb3059eecc9c6a75d0f4802af32b0374918e653dedfc16ee64e4e9');
const baseline=JSON.parse(previous).report.stay;
const report={windows:0,anchors:0,anchorYes:0,neverReturned:0,returning:0,
  gamesAfterAnchor:0, gamesWithMatch:0, candidatePlies:0, explicitCursorPreserved:0, policies:{}};
const rules={ earliest:()=>true, king:r=>r.king, twoWithKing:r=>r.king && r.n>=2 };
for(const method in rules) report.policies[method]={
  candidateChecks:0, fallbackGames:0, changedGames:0,
  firstChanged:0, firstYes:0, firstNo:0, firstContrast:0, firstGained:0, firstLost:0,
  firstYesToNo:0, firstNoToYes:0, firstForced:0, firstAllWork:0, firstSelective:0,
  firstLegalCorrect:0, firstUniformLegalExpected:0, firstSeedAnswerCorrect:0,
  firstNewlyForced:0, firstNoLongerForced:0, firstLostSelective:0,
  firstEveryWorksToForced:0, firstEveryWorksToSelective:0, firstSelectiveToNo:0,
  anyContrast:0, anyGained:0, anyLost:0, mixedFuture:0, sameCorrectAnswerThroughout:0,
};
function visible(o) {
  const king=piecesOf(o.p.fen).find(p=>p.color===o.p.side && p.role==='king');
  assert(king);
  const moves=legalMoves(o.p.fen);
  return {king:moves.some(uci=>uci.slice(0,2)===king.square), n:moves.length, ply:o.ply};
}
// Metadata only. A caller with a deliberate eligible cursor overrides every automatic rule.
function choose(rows,rule,cursor=0) {
  const at=rows.findIndex(r=>r.ply===cursor);
  if(at>=0) return {i:at,checks:0,fallback:false};
  const first=rows.findIndex(rule);
  return {i:Math.max(0,first),checks:first<0?rows.length:first+1,fallback:first<0};
}
function count(s,groups) {
  report.anchors++;
  report.anchorYes+=Number(s.yes);
  report.gamesAfterAnchor+=groups.length;
  const matches=groups.filter(g=>g.length);
  if(!matches.length) { report.neverReturned++;return; }
  report.returning++;
  report.gamesWithMatch+=matches.length;
  const metadata=matches.map(pool=>pool.map(visible));
  for(const rows of metadata) for(const [i,o] of rows.entries()) {
    report.candidatePlies++;
    for(const rule of Object.values(rules)) assert.equal(choose(rows,rule,o.ply).i,i);
    report.explicitCursorPreserved++;
  }
  const base=matches[0][0];
  const baseFlip=base.yes!==s.yes;
  const baseAny=matches.some(pool=>pool[0].yes!==s.yes);
  for(const [name,rule] of Object.entries(rules)) {
    const t=report.policies[name];
    const selected=metadata.map((rows,j)=>{
      const {i,checks,fallback}=choose(rows,rule);
      t.candidateChecks+=checks;
      t.fallbackGames+=Number(fallback);
      t.changedGames+=Number(i>0);
      return matches[j][i];
    });
    const f=selected[0], flip=f.yes!==s.yes, any=selected.some(o=>o.yes!==s.yes);
    t.firstChanged+=Number(f.ply!==base.ply);
    t.firstYes+=Number(f.yes);
    t.firstNo+=Number(!f.yes);
    t.firstContrast+=Number(flip);
    t.firstGained+=Number(flip && !baseFlip);
    t.firstLost+=Number(!flip && baseFlip);
    t.firstYesToNo+=Number(s.yes && !f.yes);
    t.firstNoToYes+=Number(!s.yes && f.yes);
    t.firstForced+=Number(f.forced);
    t.firstAllWork+=Number(f.anyLegal);
    t.firstSelective+=Number(f.selective);
    t.firstLegalCorrect+=Number(f.firstLegal);
    t.firstUniformLegalExpected+=f.randomLegal;
    t.firstSeedAnswerCorrect+=Number(f.correct.includes(s.correct[0]));
    t.firstNewlyForced+=Number(f.forced && !base.forced);
    t.firstNoLongerForced+=Number(!f.forced && base.forced);
    t.firstLostSelective+=Number(base.selective && !f.selective);
    t.firstEveryWorksToForced+=Number(base.anyLegal && f.forced);
    t.firstEveryWorksToSelective+=Number(base.anyLegal && f.selective);
    t.firstSelectiveToNo+=Number(base.selective && !f.yes);
    t.anyContrast+=Number(any);
    t.anyGained+=Number(any && !baseAny);
    t.anyLost+=Number(!any && baseAny);
    t.mixedFuture+=Number(selected.some(o=>o.yes!==f.yes));
    t.sameCorrectAnswerThroughout+=Number(s.correct.some(uci=>selected.every(o=>o.correct.includes(uci))));
  }
}
for(const {games} of sample) {
  if(games.length!==6) continue;
  audit.sampledPlayers++;audit.completeWindows++;report.windows++;
  const [game,...rest]=games;
  const line=decode(game);
  const first=match(line,game.side,'stay');
  if(!first) continue;
  const p=questionsFor(line,first.ply).prompts.find(p=>p.question==='stay');
  assert(p && p.fen===first.initial.fen);
  audit.checkSeedsConfirmed++;
  const s=details(p,game);
  count(s,rest.map(g=>eligible(decode(g),g,'stay')));
}
const b=report.policies.earliest;
assert.equal(report.windows,baseline.players);
assert.equal(report.anchors,baseline.seeds);
assert.equal(report.anchorYes,fixed.groups.stay.complete.anchorYes);
assert.equal(report.neverReturned,baseline.noReturn);
assert.equal(report.returning,baseline.returned);
assert.equal(report.gamesWithMatch,baseline.matchedGames);
assert.equal(report.candidatePlies,baseline.eligiblePlies);
assert.equal(b.firstContrast,baseline.strategies.first.firstFlip);
assert.equal(b.anyContrast,baseline.strategies.first.anyFlip);
assert.equal(b.firstAllWork,baseline.strategies.first.firstEveryLegalWorks);
assert.equal(b.firstForced,baseline.strategies.first.firstForced);
assert.equal(b.firstSelective,baseline.strategies.first.firstSelective);
assert.equal(b.sameCorrectAnswerThroughout,fixed.groups.stay.complete.commonCorrectAnswer);
for(const t of Object.values(report.policies)) {
  assert.equal(t.firstYes+t.firstNo,report.returning);
  assert.equal(t.firstAllWork+t.firstSelective,t.firstYes);
  assert.equal(t.firstContrast,t.firstYesToNo+t.firstNoToYes);
  assert.equal(t.firstContrast,b.firstContrast+t.firstGained-t.firstLost);
  assert.equal(t.anyContrast,b.anyContrast+t.anyGained-t.anyLost);
  assert.equal(t.firstForced,b.firstForced+t.firstNewlyForced-t.firstNoLongerForced);
  t.firstUniformLegalExpected=Number(t.firstUniformLegalExpected.toFixed(6));
}
assert.equal(inputs.positions,sha(readFileSync(source(positions))));
console.log(JSON.stringify({inputs,audit,report},null,2));
