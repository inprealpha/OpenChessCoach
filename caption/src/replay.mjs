import {readFileSync, writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {playUci} from '@chess-coach/shared/chess';
import {numberedMoves} from '@chess-coach/shared/engine-lines';
import {moveFacts,readLine} from '@chess-coach/shared/coach/explain';
import {caption} from './probe.ts';
import {contrast} from './caption.ts';
import {replyNote} from './reply-note.ts';

const all=gunzipSync(readFileSync(process.argv[2])).toString('utf8').trim().split('\n').map(JSON.parse);
const tactical=['leaves','attacks','double-attack','stops-guarding','skewer','pinned-attackers'];
const jsonl=(file,rows)=>writeFileSync(file,rows.map(r=>JSON.stringify(r)+'\n').join(''));
for (const split of ['development','test']) {
  const rows=all.filter(r=>r.split===split);
  const broad=[], compact=[];
  for (const {player,band,game,side,ply,grade,fen,uci,best,draw,branch,reply,prior} of rows) {
    const played=playUci(fen,uci);
    const candidate=pv=>({...playUci(fen,pv[0]),pv,score:{cp:draw?0:1}});
    const move={...played,ply,grade,side,candidates:[candidate(best),...(branch?[candidate(branch)]:[])]};
    const next=reply?.length ? {fenBefore:move.fenAfter,ply:ply+1,candidates:[{uci:reply[0],pv:reply}]} : undefined;
    const top=reply?.length ? reply : (branch?.slice(1) ?? []);
    const pl=readLine(fen,[uci,...top.slice(0,3)]);
    const bl=readLine(fen,best.slice(0,3));
    const tags=[...moveFacts(fen,uci,top.slice(0,6)),...moveFacts(fen,best[0],best.slice(1,7))].map(f=>f.kind).filter(k=>tactical.includes(k));
    const c=caption(move,next), fallback=caption(move);
    broad.push({split,player,band,game,side,ply,grade,fen,
      played:pl.map(m=>m.uci),better:bl.map(m=>m.uci),notation:[pl.map(m=>m.san),bl.map(m=>m.san)],
      tactical:tags,c:c||null,fallbackTier:fallback?.tier??null,
      replySource:reply?.length?'next':branch?.[1]?'candidate':'none',replyDisagrees:!!(reply?.length && branch?.[1] && branch[1]!==reply[0])});
    const saved=branch??[uci,...reply??[]];
    const choices=[saved,best].map((x,i)=>({played:i===0,best:i===1,moves:numberedMoves(fen,x)}));
    const past=[...prior,fen];
    const history={startFen:past[0],moves:past.slice(1).map(fenAfter=>({fenAfter}))};
    const note=replyNote(choices,history);
    const text=note?.short ?? '';
    const kind=!text?'skip':text.includes('lets you')?'recover':text.includes('covers')?'cover':text.includes('clears')?'clear':text.includes('blocks')?'block':text.includes('avoids that check')?'check':'dodge';
    compact.push({split,player,game,grade,ply,fen,played:saved.slice(0,2),better:best.slice(0,3),kind,note,baseline:!!contrast(choices)});
  }
  const people=[...new Set(rows.map(y=>y.player))];
  writeFileSync(split+'.sample.json',JSON.stringify({games:people.length*12,players:people.length,samplePlayers:people}));
  jsonl(split+'.jsonl',broad);
  jsonl(split+'.compact.jsonl',compact);
  console.log(split, rows.length,'positions,',broad.filter(r=>r.c).length,'probe captions,',compact.filter(r=>r.note).length,'compact captions');
}
