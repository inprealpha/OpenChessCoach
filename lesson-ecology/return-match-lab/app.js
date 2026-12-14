'use strict';
const $=id=>document.getElementById(id);
const {bank,tree}=JSON.parse($('data').textContent);
const families=[427,2083,712,1173,1688,1120];
const cfg={style:'focus',observe:true,adapt:true};
const studies={
 427:['d7','On d5 your king cannot guard d7. Pushing now allows Kxd7. Even Kc6 meets Kc8.','Now d7 wins. Your king guards it. Black must play Ke7, then Kc7 clears the way.'],
 2083:['e7','On e5 your king cannot guard e7. Pushing now allows Kxe7. Even Kd6 meets Kd8.','Now e7 wins. Your king guards it. Black must play Kf7, then Kd7 clears the way.'],
 712:['d5','On f4 the king guards g5, so e6 works first. Trading now leaves d5 out of reach.','On e4 the king no longer guards g5. Trade, then Kd5. The king goes around the pawn.'],
 1173:['d7','From b7 the king cannot get beside the pawn in time. The check e7+ only draws.','From c6, Kd7 or Kd6 guards the pawn’s next square. Pushing e7+ first only draws.'],
 1688:['g4','A king on g2 cannot reach g4 right away. Even the pawn push e5 only draws.','From h3 the king can reach g4. It’s the only winning move after the exchange.'],
 1120:['d5','From b4 the king cannot get to d5 right away. Pushing c6 after the trade only draws.','From c4, Kd5 goes around the far side of the pawn. Pushing c6 first only draws.']
};
const labels={focus:'Deliberate return',plain:'Unchanged Maia sample',tilt:'Gentle nudge',other:'Another defense'};
const explanations={
 focus:'Black deliberately brings back a kind of decision. Your response can change which position appears next.',
 plain:'Black’s first move is sampled from Maia-3 at 1300. Later moves use exact endgame results.',
 tilt:'The same first-move sample can shift by up to 20 percentage points toward one decision. Later moves use exact endgame results.',
 other:'Black chooses a different first reply. The game continues without a comparison on the planned decision.'
};
const files='abcdefgh', roles={k:'king',r:'rook',p:'pawn',q:'queen',b:'bishop',n:'knight'};
const locations=Array.from({length:64},(_,i)=>files[i%8]+(8-Math.floor(i/8)));
const names={}; const setups={};
function addSetup(key,id,side,kind,label) {names[key]=label;setups[key]={id,side,kind};$('position').add(new Option(label,key))}
addSetup('earlyD',427,'D','early','Start a move earlier · A');
addSetup('earlyW',427,'W','early','Start a move earlier · B');
families.forEach((id,i)=>{for(const side of ([1,2,5].includes(i)?['W','D']:['D','W']))addSetup(id+side,id,side,'main','Match '+(i+1)+' · '+((side==='D')!==[1,2,5].includes(i)?'A':'B'))});
families.forEach((id,i)=>addSetup(id+'K',id,'W','bare','Pawn ending '+(i+1)));
let game, games=[], selected='', pointer=null, focusSquare='b8', advance=0, tick=0;
const percent=n=>(n*100).toFixed(1)+'%';
function signal(text){$('announce').textContent=text}
function position(fen){
 const out={};
 fen.split(' ')[0].split('/').forEach((r,i)=>{
   let f=0;for(const p of r){if(/[0-9]/.test(p))f+=+p;else out[files[f++]+(8-i)]=p}
 });return out
}
function moveOn(pos,u) {
 const from=u.slice(0,2),to=u.slice(2,4);
 if(!pos[from])throw new Error('Illegal source '+u);
 pos[to]=u[4]?u[4].toUpperCase():pos[from];delete pos[from]
}
function scoreText(v){return v===1?'White wins':v===0?'Draw':'Black wins'}
function outcome(){return game.term==='mate'?(game.value===1?'White mates':'Black mates'):game.term==='stale'?'Stalemate':game.term==='insufficient'?'Draw · no mating material':scoreText(game.value)+' with best play'}
function shifted(p,rank=1){return (rank>3||p<.08)?p:Math.min(2*p,p+.20,Math.max(.90,p))}
function weightedMove(item){
 const r=item.reply, k=r.findIndex(m=>m[0]===item.offer), p=r[k][2], q=shifted(p,k+1);
 const mass=cfg.style==='focus'?1:cfg.style==='other'?0:cfg.style==='tilt'?q:p;
 let draw=Math.random(), chosen=0;
 if(cfg.style==='focus')chosen=k;
 else if(cfg.style==='other')chosen=r.findIndex(m=>m[0]!==item.offer);
 else for(let i=0;i<r.length;i++){
    let weight=i===k?mass:r[i][2]*(1-mass)/(1-p);
    draw-=weight; if(draw<=0||i===r.length-1){chosen=i;break}
 }
 return {row:r[chosen],p,mass}
}
function openGame(key,reason='Position selected directly.',repeat=null){
 clearTimeout(tick);advance++;cancelDrag();selected='';
 const {id,side,kind}=setups[key], pair=bank[id], item=pair[side];
 game={key,id,side,kind,pair,item,reason,turns:[],ledger:[],closed:false,active:true,expanded:false,
  flip:side,stance:cfg.style,term:null,value:1,route:-1,repeat:!!repeat,style:cfg.style,
  mode:kind==='bare'?'Pawn ending':labels[cfg.style]};
 const g=game;
 if(kind==='early'){
    g.pos=position(item.early.fen);
    g.p=item.early.routeP;g.mass=cfg.style==='focus'?1:cfg.style==='other'?0:cfg.style==='plain'?g.p:shifted(g.p,2);
    g.pressure=repeat?repeat.pressure:Math.random()<g.mass;
    g.idx=g.pressure?item.early.focus:item.early.quiet;g.number=1;
 }else if(kind==='bare'){
    g.pos=position(item.kpk);g.idx=item.bare;g.number=1;
 }else{
    const first=repeat?repeat.first:weightedMove(item), [u,san,_,idx]=first.row;
    g.p=first.p;g.mass=first.mass;g.first=first;g.pos=position(item.fen);
    moveOn(g.pos,u);g.ledger=[[1,'',san]];g.last=u;g.idx=idx;g.number=2;
    if(u===item.offer)g.route=0
 }
 focusSquare=tree[g.idx][0][0].slice(0,2);
 $('settings').close();$('promotion').close();render();
 signal('White to move. Three turns.');window.scrollTo(0,0)
}
function onMove(row){
 if(!game.active||game.closed||!tree[game.idx].includes(row))return;
 const [u,san,value,r,rs,child]=row,g=game,token=advance;
 const legal=tree[g.idx];
 g.turns.push({u,san,value,prev:g.value,choices:legal.filter(m=>m[2]===g.value).map(m=>m[1])});
 g.value=value;g.expanded=false;
 moveOn(g.pos,u);g.ledger.push([g.number++,san,'']);g.last=u;g.active=false;selected='';
 focusSquare=u.slice(2,4);
 if(!r||row.length===4){finish(r||null);return}
 render(true);signal(san+'. Black to play.');
 tick=window.setTimeout(()=>{
   if(token!==advance)return;
   moveOn(g.pos,r);g.ledger.at(-1)[2]=rs;g.last=r;
   if(g.kind==='early'&&g.turns.length===1&&u==='b1b8'&&r===g.item.offer)g.route=1;
   if(typeof child==='string'){finish(child);return}
   g.idx=child;g.active=true;
   render(true);signal('Black played '+rs+'. Your move.')
 },window.matchMedia('(prefers-reduced-motion: reduce)').matches?100:400)
}
function classify(g){
 if(g.kind==='bare')return {kind:'execution',accepted:true,success:g.turns[0].value===1,execution:g.turns[0].value===1};
 const d=g.turns[g.route]; if(!d||g.route<0)return null;
 const accepted=d.u===g.item.trade;
 const execution=g.side==='W'&&accepted&&g.turns[g.route+1]?g.turns[g.route+1].value===1:null;
 return {kind:g.side,accepted,success:d.value===1,execution}
}
function finish(term){
 const g=game;g.closed=true;g.active=false;g.term=term;g.fact=classify(g);
 if(cfg.adapt){
  const seen=games.some(a=>a.id===g.id&&a.side===g.side&&(a.kind==='bare')===(g.kind==='bare')&&a.fact);
  games.push({key:g.key,id:g.id,side:g.side,kind:g.kind,fact:g.fact,repeat:seen||g.repeat,value:g.value})
 }
 render(true);signal(outcome()+'. '+note().slice(0,2).join(' '));
}
function recommendation(){
 const a=game, eligible=games.filter(g=>g.fact&&!g.repeat);
 const fresh=k=>!games.some(g=>g.key===k||(g.fact&&g.kind==='early'&&g.id+g.side===k));
 let f=a.cleared?null:a.fact;
 if(!cfg.adapt){
   let j=families.indexOf(a.id);return [families[(j+1)%families.length]+(a.side==='W'?'D':'W'),'Fixed order. This session is not using your moves.']
 }
 if(f?.execution===false&&a.kind!=='bare'&&fresh(a.id+'K'))
    return [a.id+'K','You reached a winning pawn ending but the next move let it go. This game starts after the exchange.'];
 if(!f&&fresh(a.id+a.side))return [a.id+a.side,'The last game took a different route. The planned choice did not count.'];
 if(f&&a.kind!=='bare'&&a.id===427&&eligible.length===1&&!a.repeat){
    const twin=a.id+(a.side==='D'?'W':'D');
    if(fresh(twin))return [twin,'The same exchange has a different outcome when one king moves. The companion position is still fresh.']
 }
 const stats=s=>eligible.filter(x=>x.fact.kind===s);
 const ratio=s=>(1+stats(s).filter(x=>x.fact.success).length)/(2+stats(s).length);
 const weaker=ratio('D')<=ratio('W')?'D':'W';
 const side=Math.random()<(ratio('D')===ratio('W')?.5:.65)?weaker:(weaker==='D'?'W':'D');
 const recent=games.slice(-2).map(g=>g.id);
 const unused=families.filter(id=>fresh(id+side)),spaced=unused.filter(id=>!recent.includes(id));
 const pool=spaced.length?spaced:unused.length?unused:families.filter(id=>!recent.includes(id));
 const choice=pool[Math.floor(Math.random()*pool.length)];
 return [choice+side,!unused.length?'The small position bank is cycling. No new transfer evidence.':'After the first pair, the bot mixes positions. The less successful side of a decision gets a 65% chance when scores differ.']
}
function note(){
 const g=game, x=g.pair, i=g.item;
 if(!g.closed)return ['Play three moves as White','Tap a piece, then a square. After your third move, see who could win with best play.'];
 if(!cfg.observe)return ['Practice finished','The position was scored with best play. Comparisons are off.'];
 if(!g.fact)return ['A different line','No comparison this time. Tap here for the result, or just keep playing.'];
 if(g.kind==='bare')return [g.fact.success?'The first step worked':'The first step mattered',g.fact.success?g.turns[0].san+' kept the pawn ending winning. Compare the two king positions.':i.completion.join(' or ')+' kept the win. Try moving the king in the comparison.'];
 const d=g.turns[g.route], comp=i.completion.join(' or ');
 if(g.side==='D'){
   if(g.fact.accepted){
    if(g.id===427||g.id===2083)return ['One square changes the trade','Your king on '+x.wkD+' couldn’t guard '+studies[g.id][0]+'. Try the same exchange with the king on '+x.wkW+'.'];
    return ['The trade cost the win',i.wins[0]+' kept the win. After the trade your king could not reach '+studies[g.id][0]+' in one move.']
   }
   if(g.fact.success)return ['Delaying the exchange worked',d.san+' kept the win. Trading right away would leave your king one step short.'];
   return ['There was a third option',d.san+' gave up the win. '+i.wins[0]+' kept it. Trading would only draw.']
 }
 if(!g.fact.accepted)return ['This time the exchange wins',i.tradeSAN+' was the only winning move. After '+i.kxSAN+', play '+comp+'.'];
 if(g.fact.execution===false)return ['The exchange worked','The win slipped away one move later. After '+i.kxSAN+', '+comp+' still won.'];
 return ['The exchange worked','Only '+i.tradeSAN+' won. After '+i.kxSAN+', '+comp+' kept the win.']
}
function compareText(){
 if(!game.closed)return 'The bot may bring back a decision on purpose. No hints during play. Results assume perfect play from the final position.';
 if(!cfg.observe||!game.fact){
   const miss=game.turns.find(t=>t.value<t.prev);
   if(!cfg.observe)return 'Syzygy endgame tables evaluate every legal continuation. The result assumes both sides play perfectly from the final position.';
   return miss?'After '+miss.san+' the result changed. '+(miss.choices[0]||'Another path')+' kept the earlier result.':'Every move kept the starting result. No matching decision arose.'
 }
 return studies[game.id][game.flip==='W'?2:1]
}
function lastMove(){
 const row=game.ledger.at(-1);
 if(!row)return 'White to play';
 return row[2]?row[0]+'… '+row[2]:row[0]+'. '+row[1]
}
function comparison(){return game.expanded&&game.closed&&game.fact&&cfg.observe}
function render(animate=false){
 const g=game,c=comparison();
 $('app').className=(g.closed?'end ':'')+(g.expanded?'opened':'');
 $('opponent').innerHTML=piece('k','24')+'Private bot';
 $('last').textContent=c?'After the exchange':lastMove();
 $('turn').innerHTML=piece('K','24')+(c?'White to play':g.closed?outcome():g.active?'Your move':'Black to move');
 $('count').textContent=c?'King on '+g.pair['wk'+g.flip]:g.closed?'Game over':Math.min(3,g.turns.length+(g.active?1:0))+' of 3';
 let ledger='';
 for(let n=0;n<4;n++){const row=g.ledger[n];ledger+='<tr><td>'+(row?.[0]||n+1)+'</td><td>'+(row?.[1]||'—')+'</td><td>'+(row?.[2]||'—')+'</td></tr>'}
 $('ledger').innerHTML='<h4>'+(c?'Comparison · played moves below':g.closed?(g.turns.length===3?'Three moves completed':'Game ended early'):g.mode)+'</h4><h3>'+(c?(g.flip==='D'?'Draw after the trade':'White wins after the trade'):g.closed?outcome():g.active?'White to play':'Black to play')+'</h3><table><thead><tr><th>Move</th><th>You</th><th>Bot</th></tr></thead><tbody>'+ledger+'</tbody></table>';
 let [head,desc]=note();
 if(g.expanded)head=c?(g.id===427||g.id===2083?'Can your king guard '+studies[g.id][0]+'?':'Can your king reach '+studies[g.id][0]+'?'):g.closed?'Why this result?':'How the match works';
 const buttons=c?'<div class="switch" role="group" aria-label="Compare king positions">'+['D','W'].map(s=>'<button data-flip="'+s+'" aria-pressed="'+(s===g.flip)+'">On '+g.pair['wk'+s]+'</button>').join('')+'</div>':'';
 $('notes').innerHTML='<div class="note"><button class="observe" id="observeCard" aria-expanded="'+g.expanded+'"><span class="row headline">'+head+icon(g.expanded?'up':'down')+'</span>'+(!g.expanded?'<span class="copy summary">'+desc+'</span>':'')+'</button>'+buttons+(g.expanded?'<span class="copy">'+compareText()+'</span>':'')+'</div>';
 $('observeCard').onclick=e=>{g.expanded=!g.expanded;if(g.expanded&&g.closed)g.flip=g.side;render();if(e.detail===0)$('observeCard').focus();if(g.expanded)signal(compareText())};
 for(const btn of $('notes').querySelectorAll('[data-flip]'))btn.onclick=e=>{
    const prior=g.pair['wk'+g.flip];g.flip=btn.dataset.flip;render();if(e.detail===0)$('notes').querySelector('[aria-pressed="true"]').focus();
    animateMove(prior+g.pair['wk'+g.flip]);signal(compareText())};
 $('actions').hidden=!g.closed;
 $('details').textContent=(cfg.adapt?'Adaptive practice':'Fixed practice')+' · Everything stays in this tab';
 paint();if(animate&&g.last&&!c)animateMove(g.last)
}
function animateMove(u){
 const dest=$('sq'+u.slice(2,4)), shape=dest?.querySelector('svg');if(!shape)return;
 const dx=(files.indexOf(u[0])-files.indexOf(u[2]))*dest.clientWidth,dy=(+u[3]- +u[1])*dest.clientHeight;
 if(!dx&&!dy)return;
 shape.style.setProperty('--dx',dx+'px');shape.style.setProperty('--dy',dy+'px');shape.classList.add('enter')
}
function setupBoard(){
 for(let j=0;j<64;j++){
    let k=locations[j],e=document.createElement('button');
    e.dataset.sq=k;e.id='sq'+k;e.tabIndex=-1;e.type='button';
    e.onkeydown=ev=>{
      let i=locations.indexOf(k),f=i%8,r=Math.floor(i/8);
      if(ev.key==='Escape'){selected='';paint();return}
      const delta={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowDown:[0,1],ArrowUp:[0,-1]}[ev.key];
      if(!delta)return;
      ev.preventDefault();let dest=locations[((r+delta[1]+8)%8)*8+(f+delta[0]+8)%8];
      focusSquare=dest;paint();$('sq'+dest).focus()
    };
    e.onclick=ev=>{if(ev.detail===0)tap(k)};
    $('board').appendChild(e)
 }
}
function paint(){
 const g=game, c=comparison(), pos=c?position(g.pair[g.flip].kpk):g.pos;
 const marks=c?[g.pair['wk'+g.flip],studies[g.id][0]]:g.last?[g.last.slice(0,2),g.last.slice(2,4)]:[];
 const legal=g.active&&!g.closed?tree[g.idx]:[];
 const source=new Set(legal.map(m=>m[0].slice(0,2)));
 const targets=new Set(legal.filter(m=>m[0].startsWith(selected)).map(m=>m[0].slice(2,4)));
 for(let j=0;j<64;j++){
   let k=locations[j],e=$('sq'+k),pc=pos[k];
   let rank=k[1], file=k[0];
   e.className='cell '+((j%8+Math.floor(j/8))%2?'dark ':'')+(marks.includes(k)?'mark ':'')+(selected===k?'hot ':'')+(selected&&targets.has(k)?(pc?'take ':'hit '):'')+(source.has(k)?'pick ':'');
   e.innerHTML=(file==='a'?'<b>'+rank+'</b>':'')+(rank==='1'?'<i>'+file+'</i>':'')+(pc?piece(pc):'');
   const item=pc?(pc===pc.toUpperCase()?'White ':'Black ')+roles[pc.toLowerCase()]:'empty';
   e.setAttribute('aria-label',k+', '+item+(selected===k?', selected':selected&&targets.has(k)?', possible destination':''));
   e.tabIndex=k===focusSquare&&!g.closed?0:-1
 }
}
function tap(k){
 if(game.closed||!game.active)return;
 focusSquare=k;
 let choices=selected?tree[game.idx].filter(m=>m[0].startsWith(selected+k)):[];
 if(choices.length===1){onMove(choices[0]);return}
 if(choices.length>1){
   $('promotions').innerHTML='';
   for(let row of choices){
      const b=document.createElement('button');b.setAttribute('aria-label','Promote to '+roles[row[0][4]]);
      b.innerHTML=piece(row[0][4].toUpperCase(),'45');
      b.onclick=()=>{$('promotion').close();onMove(row)};
      $('promotions').appendChild(b)
   }
   $('promotion').showModal();return
 }
 selected=(k!==selected&&tree[game.idx].some(r=>r[0].startsWith(k)))?k:'';
 signal(selected?selected+' selected. Choose a destination.':'Selection cleared.');paint()
}
function cancelDrag(){const drag=$('drag');if(drag)drag.remove();pointer=null}
function sqAt(e){return document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-sq]')?.dataset.sq}
$('board').addEventListener('pointerdown',e=>{
 if(!game.active||e.button!==0||!e.isPrimary)return;
 const k=sqAt(e);if(!k)return;
 pointer={id:e.pointerId,k,x:e.clientX,y:e.clientY,can:tree[game.idx].some(r=>r[0].startsWith(k))};
 $('board').setPointerCapture(e.pointerId);
});
$('board').addEventListener('pointermove',e=>{
 if(!pointer||pointer.id!==e.pointerId||!pointer.can)return;
 if(!pointer.drag&&Math.hypot(e.clientX-pointer.x,e.clientY-pointer.y)>7){
   pointer.drag=true;selected=pointer.k;paint();
   const drag=document.createElement('div');drag.id='drag';drag.style.width=$('sq'+selected).clientWidth+'px';
   drag.innerHTML=piece(game.pos[selected],'100%');document.body.append(drag)
 }
 if(pointer.drag){$('drag').style.left=e.clientX+'px';$('drag').style.top=e.clientY+'px'}
});
$('board').addEventListener('pointerup',e=>{
 if(!pointer||pointer.id!==e.pointerId)return;
 const k=sqAt(e),p=pointer;cancelDrag();
 if(k)tap(p.drag?k:p.k);else{selected='';paint()}
});
$('board').addEventListener('pointercancel',()=>{cancelDrag();selected='';paint()});
function describeMenu(){
 const k=$('position').value;
 $('styleExplain').textContent=setups[k].kind==='bare'?'No rooks remain in this start. Black uses endgame tables throughout.':explanations[$('style').value];
 $('positionHelp').textContent=setups[k].kind==='early'?'You decide how to begin. The planned decision may never appear.':setups[k].kind==='bare'?'Start directly in the resulting pawn ending.':'A and B differ by one king step. The bot plays first.'
}
function menu(){
 $('style').value=cfg.style;$('position').value=game.key;$('adapt').checked=cfg.adapt;$('observe').checked=cfg.observe;
 describeMenu();
 const usable=games.filter(x=>x.fact&&!x.repeat),sat=usable.filter(x=>x.fact.success).length;
 $('audit').innerHTML='<p>'+games.length+' completed in this tab. '+usable.length+' first encounters reached the planned decision. '+sat+' kept the win at that moment. This does not measure long-term learning.</p><p>'+game.reason+'</p><p>First-reply probabilities come from a local Maia-3 5M run at 1300 for both sides. Only the first reply is sampled. The deliberate mode fixes it. Black then preserves the best available result in the Syzygy tables.</p>'+(game.closed&&game.p!==undefined?'<p>For the planned reply in this setup, the original model assigned '+percent(game.p)+'. The selected mode used '+percent(game.mass)+'.</p>':'')+'<p>Clearing the record forgets past games. No saved games are loaded.</p>';
 $('record').open=false;$('settings').showModal()
}
$('configure').innerHTML=icon();$('configure').onclick=menu;$('details').onclick=menu;
$('dismiss').onclick=()=>$('settings').close();
$('cancel').onclick=()=>$('promotion').close();
$('reset').onclick=()=>{games=[];game.cleared=true;game.reason='The prior record was cleared.';$('audit').textContent='The session record is empty.';$('record').open=true;signal('Session record cleared.')};
$('style').onchange=$('position').onchange=describeMenu;
$('apply').onclick=()=>{
 cfg.style=$('style').value;cfg.adapt=$('adapt').checked;cfg.observe=$('observe').checked;
 openGame($('position').value)
};
$('again').onclick=()=>openGame(game.key,'Exact replay. A repeated position does not count as fresh evidence.',game);
$('next').onclick=()=>{const [k,why]=recommendation();openGame(k,why)};
setupBoard();
const route=new URLSearchParams(location.hash.slice(1)),key=route.get('game'),style=route.get('mode');
if(Object.hasOwn(labels,style))cfg.style=style;
openGame(Object.hasOwn(setups,key)?key:'427D','A synthetic position starts this private session.');

