// Uses the same archive parser and account order as ../real-returns/king.mjs.
// Writes temporary game prefixes to a private directory. Do not publish that file.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const [project, archive, model, out, december] = process.argv.slice(2);
assert(project && archive && model && out, "Supply checkout, January archive, Maia-3 5M, output directory");
const sha = data => createHash('sha256').update(data).digest('hex');
const source = name => resolve(join(project, 'packages', name));
const use = name => import(pathToFileURL(source(name)));
const positions = 'web/src/reasoning/positions.ts';

function check(file, digest) {
  assert.equal(sha(readFileSync(file)),digest,file.toString());
}
check(new URL('PROTOCOL.md',import.meta.url),'567315f7a025f006a8d503be3d493ea285d451c21ae6ba81566f6c68bda55710');
check(source(positions),'79e8fe73a1657d7a2a6a53c71ab5aec5453508b502cb2fe061639c90a4342aef');
check(source('web/src/reasoning/answer.ts'),'c041dcbb4234031b3cf2c60891dded5991c50347c8222c1b0a09289295a07af9');
check(source('shared/src/chess.ts'),'442fc363bf496149ce4b803132c3e03220617e6def0e48c2e60fcd6fed546511');
check(source('backend/src/tempting-moves/maia.ts'),'fd7c4d8cd5ce4fd0eab3ad83368686e3f6c9751467fedb751f4970bc2718308e');
check(join(project,'package-lock.json'),'738c220e208f12d3ec1b65b85ed6f03235d317d508b34cbd58603a6f9591d2f8');
check(model,'10ab0eeee51592dcf1593ccac0a8bd2d64d516e0191d384370ee74d129b472e9');
check(archive,'aa40b3671fa3cf1072eb182892cd90b0e1e003a4a5943492f64b77e7f3fd1635');
if (december) check(december,'a77d132bdf7aece20f7f3b9b3aa69eae891f2a339e59bb148984c1577eba2de9');
const { matchInGame, questionsFor, assess } = await use(positions);
const { explain } = await use('web/src/reasoning/answer.ts');
const { INITIAL_FEN, playSan, legalMoves } = await use('shared/src/chess.ts');
const { MaiaTemptingMoves } = await use('backend/src/tempting-moves/maia.ts');
async function sample(archive,expected,excluded=new Set()) {
  const audit = { archiveRows:0, keptGames:0, duplicateSites:0, tiedPlayerStarts:0,
    uniquePlayers:0, invalidPlayerGames:0,
    matcherCalls:0 };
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
  assert.equal(audit.archiveRows,expected);
  const windows=[];
  if(excluded.size) audit.excluded=0;
  for (const [player,games] of byPlayer) {
    games.sort((a,b)=>a.stamp<b.stamp?-1:a.stamp>b.stamp?1:0);
    const ordered=games.filter((g,i)=>g.stamp!==games[i-1]?.stamp && g.stamp!==games[i+1]?.stamp);
    audit.tiedPlayerStarts+=games.length-ordered.length;
    if(ordered.length) {
      const order=sha(player);
      if (excluded.has(order)) audit.excluded++;
      else windows.push({order,games:ordered.slice(0,6)});
    }
  }
  byPlayer.clear(); sites.clear();
  audit.uniquePlayers=windows.length;
  windows.sort((a,b)=>a.order<b.order?-1:1);
  return {audit,windows};
}

async function input() {
  const january=await sample(archive,121332);
  if(!december) return january;
  const identities=new Set(january.windows.map(row=>row.order));
  assert.equal(identities.size,4858);
  january.windows.length=0;
  return sample(december,578262,identities);
}
const {audit,windows}=await input();
assert(windows.length >= (december ? 2048 : 4096));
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


const net=await MaiaTemptingMoves.load(readFileSync(model),1);
const output=[];
const blocks=[];
for(const first of (december?[0]:[0,2048])){
  const block={firstRank:first+1,drawn:2048,complete:0,anchors:0,returns:0,
    positive:0,choice:0,legalOnPositive:0,maiaCalls:0};
  for(const {games} of windows.slice(first,first+2048)){
    if(games.length<6) continue;
    block.complete++;
    const g=games[0], initial=decode(g), anchor=match(initial,g.side,'stay');
    if(!anchor) continue;
    assert(questionsFor(initial,anchor.ply).prompts.some(p=>p.question==='stay'));
    block.anchors++;
    for(const later of games.slice(1)){
      const line=decode(later), visit=match(line,later.side,'stay');
      if(!visit) continue;
      block.returns++;
      const {initial:p,ply}=visit;
      const witness=p.witnesses.map(w=>w.uci);
      assert.equal(assess(p,'none').correct,witness.length===0);
      if(!witness.length) break;
      block.positive++;
      const actual=p.played[0]?.uci??null;
      assert.equal(actual,line[ply]?.uci??null);
      const moves=line.slice(0,ply).map(m=>m.uci);
      const allowed=legalMoves(p.fen);
      block.legalOnPositive+=allowed.length;
      assert.equal(explain(p,'help').reason,p.why);
      assert.equal(explain(p,'none').reason,p.why);
      assert(p.why.includes('with '+p.witnesses[0].san+'.'));
      assert.deepEqual(allowed.filter(u=>assess(p,u).correct),witness);
      let preferred=witness[0];
      if(witness.length>1) {
        block.choice++;
        const guess=await net.suggest({startFen:INITIAL_FEN,moves,rating:1500,opponentRating:1500,count:allowed.length});
        block.maiaCalls++;
        preferred=guess.moves.find(u=>witness.includes(u));
        assert(preferred);
      }
      output.push({block:blocks.length,moves,actual,witness,allowed,preferred});
      break;
    }
  }
  blocks.push(block);
  console.error(block);
}
await net.close();
writeFileSync(join(out,'histories.json'),JSON.stringify({audit,blocks,output}),{flag:'wx',mode:0o600});
