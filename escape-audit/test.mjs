// One month of aggregate results. No engine, network calls or per-account output.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createReadStream, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cohort } from './cohort.mjs';

const [project, month, archive] = process.argv.slice(2);
const checksums = {
  '2014-09':'238085acf009cff4d3c31a2e3bfd4f5a544edd8b1b5dd247a974943c0168176b',
  '2015-09':'c3f9b718b2dd80545ac00d0ee8122f863353a7b901fea6ba0be06bff5675bfa7',
};
assert(project && Object.hasOwn(checksums, month) && archive, 'Supply project, YYYY-MM and .pgn.zst');
const sha = data => createHash('sha256').update(data).digest('hex');
const local = name => new URL(name, import.meta.url);
const digest = createHash('sha256');
for await (const block of createReadStream(archive)) digest.update(block);
const study = ['PROTOCOL.md','cohort.mjs','test.mjs','replay.py'];
const inputs = {
  month, archive:digest.digest('hex'), node:process.version, pythonChess:'1.11.2',
  project:'c492a86edfe775454a7909daddbdea615b5893d3',
  hashes:Object.fromEntries(study.map(f=>[f,sha(readFileSync(local(f)))])),
};
assert.equal(inputs.archive, checksums[month]);
assert.equal(inputs.hashes['PROTOCOL.md'],'6c52dc15e0bd7794cea1dccdef199dc05b6743c022d76bd7cfae08860a9b2e6e');
const files = {
  'packages/web/src/reasoning/positions.ts':'79e8fe73a1657d7a2a6a53c71ab5aec5453508b502cb2fe061639c90a4342aef',
  'packages/web/src/reasoning/data.json':'61069876c7e48972f31e68fb5747d0fcb5b9a76a4560aa1ca24d8e519b544458',
  'packages/web/src/lib/obstruction.ts':'0e26d0ead2ab175172c5104fe85b5b157d3107a69ff2198b5fabaa379e2585d0',
  'packages/shared/src/chess.ts':'442fc363bf496149ce4b803132c3e03220617e6def0e48c2e60fcd6fed546511',
  'packages/shared/src/coach/engine-tool.ts':'b97fa9bb54a9428fb4aebe2da840f525291a872be2d126221ba0da383992e145',
  'packages/shared/src/coach/explain.ts':'175b7bcb68a757a3a3258f4622fb9ef4553898bcf2b23d0ce7725221eb2205fc',
  'packages/shared/src/coach/types.ts':'949373c661e29dc584c1f7ba445b408c9578d8b5f6c73d998541ff1e0b1bbea3',
  'packages/shared/src/setup.ts':'eaf922ced3a53b72d1128576b0545fbd4d2650cacd28704724eab7a2dd165a59',
  'package-lock.json':'738c220e208f12d3ec1b65b85ed6f03235d317d508b34cbd58603a6f9591d2f8',
};
function verifyProject() {
  for(const [file, expected] of Object.entries(files))
    assert.equal(sha(readFileSync(resolve(project,file))), expected, file);
}
verifyProject();
const use = file => import(pathToFileURL(resolve(project,'packages',file)));
const {matchInGame, questionsFor, assess} = await use('web/src/reasoning/positions.ts');
const {INITIAL_FEN, playSan, legalMoves, piecesOf, positionKey} = await use('shared/src/chess.ts');
const audit = {archiveRows:0,duplicateSites:0,keptGames:0,tiedStarts:0,accounts:0,partition:0,
  sampled:0,lengths:[0,0,0,0,0,0,0],windowGames:0,sharedGames:0,missingRatings:0,
  decodedGames:0,invalidGames:0,matcherCalls:0,anchorsConfirmed:0,explicitChoicesChecked:0,
  legalMovesAssessed:0,echoesAssessed:0,independentGames:0,independentOffers:0};
const full = await cohort(archive,month,audit);
const reference = spawn('python3',[fileURLToPath(local('replay.py'))],{stdio:['pipe','pipe','inherit']});
const finished = once(reference,'close');
let reply = '';
reference.stdout.setEncoding('utf8').on('data',chunk=>{ reply+=chunk; });

// Only a cursor and the two eligibility signals reach these selectors.
const rules = {earliest:()=>true, legal:r=>r.canKing, played:r=>r.didKing};
function choose(rows,rule,cursor=0) {
  const exact = rows.findIndex(r=>r.ply===cursor);
  if(exact>=0) return {i:exact, inspected:0, fallback:false};
  const i = rows.findIndex(rule);
  return {i:Math.max(i,0), inspected:i<0?rows.length:i+1, fallback:i<0};
}
function offer({initial:p,ply},line,side,afterClaim,expected) {
  assert(p.question==='stay' && p.side!==side && line[ply-1].side===side);
  assert(p.fen===line[ply-1].fenAfter && p.last.fenAfter===p.fen);
  const actual = line[ply];
  assert(p.played[0]?.uci===actual?.uci && p.played[0]?.fenAfter===actual?.fenAfter);
  const king = piecesOf(p.fen).find(piece=>piece.color===p.side && piece.role==='king');
  const legal = legalMoves(p.fen);
  assert(king && legal.length && (!actual || (actual.side===p.side && legal.includes(actual.uci))));
  const isKing = uci=>uci.startsWith(king.square);
  const other = legal.filter(m=>!isKing(m));
  const yes = other.length>0;
  assert(p.witnesses.length===other.length && p.witnesses.every((m,i)=>m.uci===other[i]));
  assert(assess(p,'none').correct===!yes);
  for(const uci of legal) {
    assert(assess(p,uci).correct===!isKing(uci));
    audit.legalMovesAssessed++;
  }
  const didKing = Boolean(actual && isKing(actual.uci));
  const status = !actual?'missing':!didKing?'nonKing':yes?'kingYes':'kingNo';
  if(actual) {
    assert(didKing===actual.san.startsWith('K'));
    assert(assess(p,didKing?'none':actual.uci).correct===(status!=='kingYes'));
    audit.echoesAssessed++;
  }
  expected.push([ply,afterClaim,p.side,[...legal].sort(),[...other].sort(),status]);
  const canKing = legal.some(isKing);
  return {visible:{ply,canKing,didKing}, afterClaim, side:p.side, yes,
    result:!actual?(yes?'missingYes':'missingNo'):status, error:status==='kingYes',
    firstLegal:!isKing(legal[0]), forced:legal.length===1, mixed:yes&&canKing,
    allWork:!canKing, legal:legal.length, answers:other.length};
}
async function eligible(game,anchor=false) {
  audit.decodedGames++;
  const words = game.moves.replace(/\{[^}]*\}/g,' ').replace(/\d+\.+/g,' ')
    .replace(/\$\d+|[!?]/g,'').trim().split(/\s+/).filter(w=>!['1-0','0-1','1/2-1/2','*'].includes(w));
  const line = [], seen = new Map([[positionKey(INITIAL_FEN),1]]);
  let fen = INITIAL_FEN, cutoff = Infinity;
  for(const san of words) {
    const move = playSan(fen,san);
    if(!move) { audit.invalidGames++; return []; }
    line.push({...move,ply:line.length+1,side:line.length%2?'black':'white',candidates:[]});
    fen = move.fenAfter;
    const key = positionKey(fen), n = (seen.get(key)??0)+1;
    seen.set(key,n);
    if(n>=3 || Number(fen.split(' ')[4])>=100) cutoff=Math.min(cutoff,line.length);
  }
  function match(cursor) {
    audit.matcherCalls++;
    return matchInGame(line,game.side,'stay',cursor);
  }
  const first = match(0), expected = [], offers = [];
  function add(found) {
    offers.push(offer(found,line,game.side,found.ply>cutoff,expected));
  }
  if(first && anchor) {
    const p = questionsFor(line,first.ply).prompts.find(p=>p.question==='stay');
    assert(p && p.fen===first.initial.fen && p.witnesses.length===first.initial.witnesses.length);
    assert(p.witnesses.every((m,i)=>m.uci===first.initial.witnesses[i].uci));
    audit.anchorsConfirmed++;
    add(first);
  } else if(first) {
    for(const move of line) {
      if(move.side!==game.side || !move.san.endsWith('+')) continue;
      const current = match(move.ply);
      assert(current);
      if(current.ply===move.ply) add(current);
      else assert.equal(current.ply, first.ply);
    }
    const rows = offers.map(o=>o.visible);
    assert(rows.length && rows[0].ply===first.ply);
    for(const [i,row] of rows.entries()) {
      for(const rule of Object.values(rules)) assert.equal(choose(rows,rule,row.ply).i,i);
      audit.explicitChoicesChecked++;
    }
  }
  // No identity, rating or game ID goes to the independent rules library.
  const record = [words,line.map(m=>m.uci),game.side,anchor,expected];
  if(!reference.stdin.write(JSON.stringify(record)+'\n')) await once(reference.stdin,'drain');
  return offers;
}

const counts = keys=>Object.fromEntries(keys.map(k=>[k,0]));
const outcomes = ['nonKing','kingYes','kingNo','missingYes','missingNo'];
const boardKeys = ['yes','allWork','forced','mixed','firstLegal','legal','answers'];
const boards = ()=>({n:0,...counts(outcomes),...counts(boardKeys),echoCorrect:0,oneAlternative:0,
  white:counts(outcomes),black:counts(outcomes)});
function tally(t,f) {
  t.n++;
  t[f.result]++;
  t[f.side][f.result]++;
  for(const k of boardKeys) t[k]+=Number(f[k]);
  t.echoCorrect+=Number(f.result==='nonKing' || f.result==='kingNo');
  t.oneAlternative+=Number(f.error && f.answers===1);
}
const flags = ['yes','error','mixed','forced','firstContrast','anyContrast','bothLater','anyError'];
const changes = ()=>Object.fromEntries(flags.map(k=>[k,{added:0,removed:0}]));
function policy(name) {
  return {first:boards(),later:boards(),switched:counts(outcomes),fallback:counts(outcomes),
    inspected:0,changed:0,reverted:0,firstChanged:0,firstFallback:0,
    ...counts(flags),yesToNo:0,noToYes:0,
    ...(name==='earliest'?{}:{vsEarliest:changes()}),
    ...(name==='played'?{vsLegal:changes()}:{})};
}
function group() {
  return {complete:0,anchors:boards(),returningAnchors:boards(),returning:0,matchedGames:0,candidates:0,
    afterClaim:{anchors:0,laterCandidates:0,laterGamesWithNoEarlierCheck:0},
    beforeCutoff:{anchors:0,anchorYes:0,returning:0,matchedGames:0,candidates:0,
      earliest:counts(['allWork','forced','yes','mixed','firstLegal','firstContrast','anyContrast','mixedLater','changed','inspected']),
      king:counts(['allWork','forced','yes','mixed','firstLegal','firstContrast','anyContrast','mixedLater','changed','inspected'])},
    earliest:policy('earliest'),legal:policy('legal'),played:policy('played')};
}
function select(t,pools,rule) {
  return pools.map((pool,j)=>{
    const {i,inspected,fallback}=choose(pool.map(o=>o.visible),rule);
    const pick=pool[i];
    t.inspected+=inspected;
    t.changed+=Number(i>0);
    if(t.later) {
      tally(t.later,pick);
      t.reverted+=Number(fallback);
      if(j===0) {
        tally(t.first,pick);
        if(i>0) { t.firstChanged++; t.switched[pick.result]++; }
        if(fallback) { t.firstFallback++; t.fallback[pick.result]++; }
      }
    }
    return pick;
  });
}
function measures(a,s) {
  const f=s[0];
  return {yes:f.yes,error:f.error,mixed:f.mixed,forced:f.forced,firstContrast:f.yes!==a.yes,
    anyContrast:s.some(o=>o.yes!==a.yes),bothLater:s.some(o=>o.yes!==f.yes),anyError:s.some(o=>o.error)};
}
function beforeCutoff(t,a,pools) {
  if(a.afterClaim) return;
  t.anchors++;
  t.anchorYes+=Number(a.yes);
  const old=pools.map(pool=>pool.filter(o=>!o.afterClaim)).filter(pool=>pool.length);
  if(!old.length) return;
  t.returning++;
  t.matchedGames+=old.length;
  t.candidates+=old.reduce((sum,p)=>sum+p.length,0);
  for(const [name,rule] of [['earliest',rules.earliest],['king',rules.legal]]) {
    const p=t[name], s=select(p,old,rule), m=measures(a,s);
    for(const k of ['allWork','forced','yes','mixed','firstLegal']) p[k]+=Number(s[0][k]);
    p.firstContrast+=Number(m.firstContrast);
    p.anyContrast+=Number(m.anyContrast);
    p.mixedLater+=Number(m.bothLater);
  }
}
function pair(t,current,baseline) {
  for(const k of flags) if(current[k]!==baseline[k]) t[k][current[k]?'added':'removed']++;
}
function record(g,a,pools) {
  g.complete++;
  if(!a) return;
  tally(g.anchors,a);
  beforeCutoff(g.beforeCutoff,a,pools);
  g.afterClaim.anchors+=Number(a.afterClaim);
  if(!pools.length) return;
  g.returning++;
  tally(g.returningAnchors,a);
  g.matchedGames+=pools.length;
  for(const pool of pools) {
    g.candidates+=pool.length;
    g.afterClaim.laterCandidates+=pool.filter(o=>o.afterClaim).length;
    g.afterClaim.laterGamesWithNoEarlierCheck+=Number(pool[0].afterClaim);
  }
  const measured={};
  for(const [name,rule] of Object.entries(rules)) {
    const t=g[name], s=select(t,pools,rule), m=measures(a,s);
    measured[name]=m;
    for(const k of flags) t[k]+=Number(m[k]);
    t.yesToNo+=Number(a.yes&&!s[0].yes);
    t.noToYes+=Number(!a.yes&&s[0].yes);
    if(t.vsEarliest) pair(t.vsEarliest,m,measured.earliest);
    if(t.vsLegal) pair(t.vsLegal,m,measured.legal);
  }
}

const all=group(),under1500=group();
for(const [game,...later] of full) {
  const [anchor]=await eligible(game,true);
  const pools=[];
  if(anchor) for(const game of later) {
    const pool=await eligible(game);
    if(pool.length) pools.push(pool);
  }
  record(all,anchor,pools);
  if(!Number.isFinite(game.rating)) audit.missingRatings++;
  else if(game.rating<1500) record(under1500,anchor,pools);
  if(all.complete%512===0) console.error(month,all.complete,'complete windows');
}
reference.stdin.end();
assert.equal((await finished)[0],0);
[audit.independentGames,audit.independentOffers]=JSON.parse(reply);
assert.equal(audit.independentGames,audit.decodedGames-audit.invalidGames);
assert.equal(audit.independentOffers,all.anchors.n+all.candidates);
assert.equal(all.complete,audit.lengths[6]);
assert.equal(all.anchors.n,audit.anchorsConfirmed);
assert.equal(all.candidates,audit.explicitChoicesChecked);
assert.equal(audit.decodedGames,all.complete+5*all.anchors.n);
verifyProject();
console.log(JSON.stringify({inputs,audit,all,under1500},null,2));
