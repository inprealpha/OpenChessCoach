// The same two-pass sample as the original comparison, kept separate from scoring.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';

const sha = data => createHash('sha256').update(data).digest('hex');
export async function cohort(archive, month, audit) {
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
return full;
}
