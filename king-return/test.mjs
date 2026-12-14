// Aggregate-only replication for one held-out month. No engine or network calls.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createReadStream, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [project, month, archive] = process.argv.slice(2);
const checksums = {
  '2014-09':'238085acf009cff4d3c31a2e3bfd4f5a544edd8b1b5dd247a974943c0168176b',
  '2015-09':'c3f9b718b2dd80545ac00d0ee8122f863353a7b901fea6ba0be06bff5675bfa7',
};
assert(project && Object.hasOwn(checksums, month) && archive, 'Supply project root, YYYY-MM and .pgn.zst');
const sha = data => createHash('sha256').update(data).digest('hex');
const digest = createHash('sha256');
for await (const block of createReadStream(archive)) digest.update(block);
const inputs = {
  month, archive: digest.digest('hex'), node: process.version,
  protocol: sha(readFileSync(new URL('PROTOCOL.md',import.meta.url))),
  script: sha(readFileSync(new URL(import.meta.url))),
  project: 'bb18e3be207201250e967462b7b4f3507d0c7429',
};
assert.equal(inputs.archive,checksums[month]);
assert.equal(inputs.protocol,'557de0a6638f0d5320dfc61eb904cc76d834775f5a4fe4f6feb576bbd917ad63');
const files = {
  'packages/web/src/reasoning/positions.ts':'386f8a8d6242b14e3056664b17b2057e3c371931432984a9972e080d0ef0bdd8',
  'packages/shared/src/chess.ts':'61923050f3e4e7cad4ff627224b7d0187681eae40a3473107cac53e5b416d2a1',
  'packages/shared/src/coach/engine-tool.ts':'b97fa9bb54a9428fb4aebe2da840f525291a872be2d126221ba0da383992e145',
  'packages/shared/src/coach/explain.ts':'175b7bcb68a757a3a3258f4622fb9ef4553898bcf2b23d0ce7725221eb2205fc',
  'packages/shared/src/setup.ts':'eaf922ced3a53b72d1128576b0545fbd4d2650cacd28704724eab7a2dd165a59',
  'package-lock.json':'738c220e208f12d3ec1b65b85ed6f03235d317d508b34cbd58603a6f9591d2f8',
};
function verifyProject() {
  for(const [file,expected] of Object.entries(files))
    assert.equal(sha(readFileSync(resolve(project,file))),expected,file);
}
verifyProject();
const use = file => import(pathToFileURL(resolve(project,'packages',file)));
const {matchInGame,questionsFor,assess}=await use('web/src/reasoning/positions.ts');
const {INITIAL_FEN,playSan,legalMoves,piecesOf,positionKey,outcomeOf}=await use('shared/src/chess.ts');
const audit = {archiveRows:0,duplicateSites:0,keptGames:0,tiedStarts:0,accounts:0,partition:0,
  sampled:0,lengths:[0,0,0,0,0,0,0],windowGames:0,sharedGames:0,missingRatings:0,
  decodedGames:0,invalidGames:0,matcherCalls:0,anchorsConfirmed:0,explicitChoicesChecked:0};

// Read twice to avoid storing a month of movetext. Keep only UTC starts and
// source row indices on pass one. Copy keys so they cannot pin a stream block.
async function scan(visit) {
  const z = spawn('zstd',['-qdc','--',archive],{stdio:['ignore','pipe','inherit']});
  const done=once(z,'close');
  let tail='',row=0;
  z.stdout.setEncoding('utf8');
  for await (const chunk of z.stdout) {
    const block=tail+chunk;
    let start=0,next;
    while ((next=block.indexOf('\n[Event ',start))!==-1) {
      if(next>start) visit(block.slice(start,next),++row);
      start=next+1;
    }
    tail=block.slice(start);
  }
  if(tail.trim()) visit(tail,++row);
  assert.equal((await done)[0],0);
  return row;
}
const copy = s => Buffer.from(s).toString();
function parse(raw) {
  const end=raw.indexOf('\n\n');
  assert(end>0 && raw.startsWith('[Event '));
  const h={};
  for(const m of raw.slice(0,end).matchAll(/^\[(Event|Site|White|Black|Result|UTCDate|UTCTime|WhiteElo|BlackElo) "(.*)"\]$/gm))
    h[m[1]]=m[2];
  assert(h.Site && h.White && h.Black && h.Event);
  return {h,body:raw.slice(end+2).trim()};
}
const stride=10_000_000;
const sites=new Set(), accounts=new Map();
function index(raw,row) {
  const {h,body}=parse(raw);
  if(sites.has(h.Site)) {audit.duplicateSites++;return;}
  sites.add(copy(h.Site));
  const a=h.White.toLowerCase(),b=h.Black.toLowerCase();
  if(!/^Rated (Blitz|Bullet|Classical) /.test(h.Event) ||
      !['1-0','0-1','1\/2-1\/2'].includes(h.Result) || !/^1\.\s+\S/.test(body) ||
      a===b || [a,b].some(p=>['?','anonymous','-'].includes(p))) return;
  assert(/^\d{4}\.\d{2}\.\d{2}$/.test(h.UTCDate) && /^\d\d:\d\d:\d\d$/.test(h.UTCTime));
  // A packed key is exact for every permitted date and source row.
  assert(row<stride);
  const time=Date.parse(h.UTCDate.replaceAll('.','-')+'T'+h.UTCTime+'Z')/1000 - Date.UTC(2013,0,1)/1000;
  const key=time*stride+row;
  assert(time>=0 && Number.isSafeInteger(key));
  audit.keptGames++;
  for(const name of [a,b]) {
    const list=accounts.get(name);
    if(list) list.push(key);
    else accounts.set(copy(name),[key]);
  }
}
console.error(month,'indexing');
audit.archiveRows=await scan(index);
sites.clear();
const windows=[], second=key=>Math.floor(key/stride);
for(const [name,starts] of accounts) {
  starts.sort((a,b)=>a-b);
  const ordered=starts.filter((v,i)=>second(v)!==second(starts[i-1]) && second(v)!==second(starts[i+1]));
  audit.tiedStarts+=starts.length-ordered.length;
  if(!ordered.length) continue;
  audit.accounts++;
  const rank=sha('stay-test/'+name);
  if(parseInt(rank.at(-1),16)%2===Number(month==='2015-09'))
    windows.push({rank,name,rows:ordered.slice(0,6).map(x=>x%stride)});
}
accounts.clear();
windows.sort((a,b)=>a.rank<b.rank?-1:a.rank>b.rank?1:0);
audit.partition=windows.length;
const sample=windows.slice(0,4096);
windows.length=0;
audit.sampled=sample.length;
assert.equal(audit.sampled,4096);
const wanted=new Map(), full=[];
for(const {name,rows} of sample) {
  audit.lengths[rows.length]++;
  if(rows.length!==6) continue;
  const games=[];
  full.push(games);
  for(const row of rows) {
    const game={};
    games.push(game);
    if(!wanted.has(row)) wanted.set(row,[]);
    wanted.get(row).push({name,game});
  }
}
sample.length=0;
audit.windowGames=wanted.size;
audit.sharedGames=6*full.length-wanted.size;
console.error(month,'collecting',full.length,'complete windows');
const count=await scan((raw,row)=>{
  const targets=wanted.get(row);
  if(!targets) return;
  const {h,body}=parse(raw);
  for(const {name,game} of targets) {
    const white=h.White.toLowerCase()===name;
    assert(white || h.Black.toLowerCase()===name);
    game.side=white?'white':'black';
    game.rating=Number(white?h.WhiteElo:h.BlackElo);
    game.moves=copy(body);
  }
  wanted.delete(row);
});
assert.equal(count,audit.archiveRows);
assert.equal(wanted.size,0);

// Supplement requested after the protocol was frozen. Never used in selection.
const drawAudit={decodedAccountGames:0,continued:0,threefold:0,halfmove100:0,
  affectedWindows:0,laterOwnLiveCheck:0,noEarlierOwnCheck:0,windowsWithLaterCheck:0};
function inspectDraw(line,side) {
  drawAudit.decodedAccountGames++;
  const seen=new Map([[positionKey(INITIAL_FEN),1]]);
  let pastClaim=false, earlier=false;
  for(const m of line) {
    const key=positionKey(m.fenAfter);
    const count=(seen.get(key)??0)+1;
    seen.set(key,count);
    const halfmoves=Number(m.fenAfter.split(' ')[4]);
    if(count>=5 || halfmoves>=150) break;
    if(count>=3 || halfmoves>=100) {
      if(!pastClaim && m.ply<line.length) {
        drawAudit.continued++;
        drawAudit.threefold+=Number(count>=3);
        drawAudit.halfmove100+=Number(halfmoves>=100);
      }
      pastClaim=true;
      continue;
    }
    if(pastClaim && outcomeOf(m.fenAfter)) break;
    if(m.side!==side || !m.san.endsWith('+')) continue;
    if(!pastClaim) { earlier=true;continue; }
    drawAudit.laterOwnLiveCheck++;
    drawAudit.noEarlierOwnCheck+=Number(!earlier);
    break;
  }
}
function decode(game) {
  audit.decodedGames++;
  const words=game.moves.replace(/\{[^}]*\}/g,' ').replace(/\d+\.+/g,' ')
    .replace(/\$\d+|[!?]/g,'').trim().split(/\s+/).filter(w=>!['1-0','0-1','1/2-1/2','*'].includes(w));
  const line=[];
  let fen=INITIAL_FEN;
  for(const san of words) {
    const move=playSan(fen,san);
    if(!move) { audit.invalidGames++;return []; }
    line.push({...move,ply:line.length+1,side:line.length%2?'black':'white',candidates:[]});
    fen=move.fenAfter;
  }
  inspectDraw(line,game.side);
  return line;
}
function match(line,game,cursor) {
  audit.matcherCalls++;
  const found=matchInGame(line,game.side,'stay',cursor);
  if(found) {
    const {ply,initial:p}=found;
    assert(p.question==='stay' && line[ply-1].side===game.side && p.side!==game.side);
    assert(p.fen===line[ply-1].fenAfter && p.last.fenAfter===p.fen);
  }
  return found;
}
function offer({initial:p,ply}) {
  const legal=legalMoves(p.fen);
  const king=piecesOf(p.fen).find(m=>m.color===p.side && m.role==='king');
  assert(king && legal.length>0);
  const other=legal.filter(move=>!move.startsWith(king.square));
  assert(other.length===p.witnesses.length && other.every((uci,i)=>uci===p.witnesses[i].uci));
  const yes=other.length>0,all=other.length===legal.length,forced=legal.length===1;
  const firstLegal=assess(p,legal[0]).correct;
  assert(assess(p,'none').correct===!yes && firstLegal===other.includes(legal[0]));
  const visible={ply,n:legal.length,king:legal.some(uci=>uci.startsWith(king.square))};
  assert(visible.king===!all);
  return {visible,yes,all,forced,mixed:yes && !all,firstLegal,randomLegal:other.length/legal.length};
}
const rules = {earliest:()=>true,king:r=>r.king,twoWithKing:r=>r.king && r.n>=2};
function choose(rows,rule,cursor=0) {
  const exact=rows.findIndex(r=>r.ply===cursor);
  if(exact>=0) return {i:exact,inspected:0,fallback:false};
  const i=rows.findIndex(rule);
  return {i:Math.max(i,0),inspected:i<0?rows.length:i+1,fallback:i<0};
}
function eligible(game) {
  const line=decode(game);
  const first=match(line,game,0);
  if(!first) return [];
  const offers=[];
  for(const move of line) {
    if(move.side!==game.side || !move.san.endsWith('+')) continue;
    const current=match(line,game,move.ply);
    assert(current);
    if(current.ply===move.ply) offers.push(offer(current));
    else assert.equal(current.ply,first.ply);
  }
  const rows=offers.map(o=>o.visible);
  assert(rows.length && rows[0].ply===first.ply);
  for(const [i,row] of rows.entries()) {
    for(const rule of Object.values(rules)) assert.equal(choose(rows,rule,row.ply).i,i);
    audit.explicitChoicesChecked++;
  }
  return offers;
}

const metrics=['allWork','forced','allAndForced','allOrForced','mixed','yes','firstLegal',
  'firstContrast','yesToNo','noToYes','anyContrast','mixedLater'];
const byMetric=make=>Object.fromEntries(metrics.map(key=>[key,make()]));
function summary() {
  const policies={};
  for(const name of Object.keys(rules)) policies[name]={
    inspected:0,exhausted:0,changed:0,inspectedMoreThanOne:0,maxInspected:0,firstChanged:0,
    ...byMetric(()=>0),uniformExpected:0,
    ...(name==='earliest'?{}:{vsEarliest:byMetric(()=>({added:0,removed:0}))}),
  };
  return {complete:0,anchors:0,anchorYes:0,neverReturned:0,returning:0,matchedGames:0,candidates:0,policies};
}
function record(group,anchor,pools) {
  group.complete++;
  if(!anchor) return;
  group.anchors++;
  group.anchorYes+=Number(anchor.yes);
  if(!pools.length) { group.neverReturned++;return; }
  group.returning++;
  group.matchedGames+=pools.length;
  const visible=pools.map(pool=>pool.map(o=>o.visible));
  group.candidates+=pools.reduce((n,pool)=>n+pool.length,0);
  let baseline;
  for(const [name,rule] of Object.entries(rules)) {
    const t=group.policies[name];
    const sequence=visible.map((rows,j)=>{
      const {i,inspected,fallback}=choose(rows,rule);
      t.inspected+=inspected;
      t.exhausted+=Number(fallback);
      t.changed+=Number(i>0);
      t.inspectedMoreThanOne+=Number(inspected>1);
      t.maxInspected=Math.max(t.maxInspected,inspected);
      return pools[j][i];
    });
    const f=sequence[0];
    const flags={
      allWork:f.all,forced:f.forced,allAndForced:f.all && f.forced,allOrForced:f.all || f.forced,
      mixed:f.mixed,yes:f.yes,firstLegal:f.firstLegal,
      firstContrast:f.yes!==anchor.yes,yesToNo:anchor.yes && !f.yes,noToYes:!anchor.yes && f.yes,
      anyContrast:sequence.some(o=>o.yes!==anchor.yes),mixedLater:sequence.some(o=>o.yes!==f.yes),
    };
    t.uniformExpected+=f.randomLegal;
    t.firstChanged+=Number(f!==pools[0][0]);
    if(name==='earliest') baseline=flags;
    for(const key of metrics) {
      assert(typeof flags[key]==='boolean');
      t[key]+=Number(flags[key]);
      if(flags[key]!==baseline[key]) t.vsEarliest[key][flags[key]?'added':'removed']++;
    }
  }
}
function verify(g) {
  assert.equal(g.anchors,g.returning+g.neverReturned);
  const b=g.policies.earliest;
  assert.equal(g.matchedGames,b.inspected);
  assert.equal(b.changed,0);
  for(const t of Object.values(g.policies)) {
    assert.equal(t.yes,t.allWork+t.mixed);
    assert.equal(t.allOrForced,t.allWork+t.forced-t.allAndForced);
    assert.equal(t.firstContrast,t.yesToNo+t.noToYes);
    assert(t.firstContrast<=t.anyContrast && t.mixedLater<=t.anyContrast && t.anyContrast<=g.returning);
    assert(t.inspected>=g.matchedGames && t.inspected<=g.candidates);
    t.uniformExpected=Number(t.uniformExpected.toFixed(6));
    if(!t.vsEarliest) continue;
    for(const key of metrics) {
      const {added,removed}=t.vsEarliest[key];
      assert.equal(t[key],b[key]+added-removed);
    }
    assert.equal(t.vsEarliest.allWork.added,0);
    assert.equal(t.vsEarliest.mixed.removed,0);
  }
  const strict=g.policies.twoWithKing.vsEarliest;
  assert.equal(strict.forced.added,0);
  assert.equal(strict.allOrForced.added,0);
}
const all=summary(),under1500=summary();
for(const [game,...later] of full) {
  const before=drawAudit.continued, priorChecks=drawAudit.laterOwnLiveCheck;
  const line=decode(game);
  const first=match(line,game,0);
  let anchor,pools;
  if(first) {
    const p=questionsFor(line,first.ply).prompts.find(p=>p.question==='stay');
    assert(p && p.fen===first.initial.fen && p.witnesses.length===first.initial.witnesses.length);
    audit.anchorsConfirmed++;
    anchor=offer(first);
    pools=later.map(eligible).filter(pool=>pool.length);
  }
  drawAudit.affectedWindows+=Number(drawAudit.continued>before);
  drawAudit.windowsWithLaterCheck+=Number(drawAudit.laterOwnLiveCheck>priorChecks);
  record(all,anchor,pools);
  if(!Number.isFinite(game.rating)) audit.missingRatings++;
  else if(game.rating<1500) record(under1500,anchor,pools);
  if(all.complete%512===0) console.error(month,all.complete,'windows evaluated');
}
verify(all);
verify(under1500);
assert.equal(all.complete,audit.lengths[6]);
assert.equal(all.anchors,audit.anchorsConfirmed);
assert.equal(all.candidates,audit.explicitChoicesChecked);
assert.equal(audit.decodedGames,all.complete+5*all.anchors);
verifyProject();
assert.equal(drawAudit.decodedAccountGames,audit.decodedGames-audit.invalidGames);
console.log(JSON.stringify({inputs,audit,all,under1500,drawAudit},null,2));
