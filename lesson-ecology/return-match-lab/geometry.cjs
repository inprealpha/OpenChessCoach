const {webkit,chromium}=require("playwright")
const {resolve}=require("node:path"), {pathToFileURL}=require("node:url")
const assert=require("node:assert/strict")
async function main(){
 const mobile=process.env.ENGINE!=='chrome';
 const browser=await (mobile?webkit:chromium).launch({headless:true});
 let errors=[];
 try{
 const page=await browser.newPage({isMobile:mobile,hasTouch:mobile,viewport:mobile?{width:393,height:659}:{width:1280,height:800},deviceScaleFactor:mobile?3:1,reducedMotion:'reduce'})
 page.setDefaultTimeout(6000)
 page.on('pageerror',e=>errors.push(e.message))
 page.on('request',req=>{if(!req.url().startsWith('file:'))errors.push(req.url())})
 await page.goto(pathToFileURL(resolve('return-match.html')).href)
 const sizes=mobile?[[393,659],[375,600],[360,620],[320,540],[430,740],[740,330]]:[[1024,768],[1440,900],[1280,720]]
 for(let [width,height] of sizes){
   await page.setViewportSize({width,height});
   let q=await page.evaluate(()=>{
     let measure=()=>{
       const bounds=Object.fromEntries(['board','notes','actions'].map(id=>{let b=$(id).getBoundingClientRect();return [id,[Math.round(b.width),Math.round(b.bottom)]]}));
       return [document.documentElement.scrollWidth,document.documentElement.scrollHeight,bounds.board[0],bounds.board[1],bounds.notes[1],bounds.actions[1]]
     };
     let maxes=[0,0,0,0,0,0],longest='';
     const record=k=>{let m=measure();if(m[1]>maxes[1])longest=k;maxes=maxes.map((v,i)=>Math.max(v,m[i]))};
     openGame('427D');let start=measure();game.expanded=true;render();let intro=measure();
     for(let key of Object.keys(setups)){
         openGame(key);
         if(game.kind==='early')game.route=0;
         let i=game.item,trade=tree[game.idx].find(r=>r[0]===i.trade)||tree[game.idx][0];
         game.turns=[{u:trade[0],san:trade[1],value:trade[2],prev:1,choices:['d7']},{u:'a1a2',san:'Ka2',value:0,prev:1,choices:['d7']}];
         game.closed=true;game.active=false;game.value=0;game.fact=classify(game);render();record(key)
         game.expanded=true;game.flip='D';render();record(key+'-D')
         game.flip='W';render();record(key+'-W')
     }
     return {start,intro,maxes,longest}
   })
   console.log(width,height,JSON.stringify(q))
 }
 await page.setViewportSize(mobile?{width:393,height:659}:{width:1280,height:800})
 let r=await page.evaluate(async()=>{
    let count=0,ignored=0,promos=0; const realTimeOut=window.setTimeout;
    let original=Math.random;
    try{
       window.setTimeout=(f,t)=>{f();return 0};
       for(let mode of ['focus','other','tilt','plain']){
          cfg.style=mode;
          for(let key of Object.keys(setups)){
             openGame(key);
             let order=0;
             while(!game.closed){
                let rows=tree[game.idx],row=rows.find(m=>m[2]===1)||rows[0];
                onMove(row);order++;
                if(order>3)throw new Error('too long')
             }
             if(mode==='other'&&game.kind!=='bare'&&game.fact)throw new Error('wrong attribution');
             if(!game.fact)ignored++;
             if(!setups[recommendation()[0]])throw new Error('invalid next position');
             count++;
          }
       }
       for(let f of ['q','n','r','b']){
          openGame('427K');
          for(let u of ['d6d7','c6c7','d7d8'+f])onMove(tree[game.idx].find(r=>r[0]===u));
          if(game.pos.d8!==f.toUpperCase())throw new Error('promotion');
          promos++
       }
    }finally{window.setTimeout=realTimeOut;Math.random=original}
    return {count,ignored,promos}
 })
 console.log('branch checks',r)
 await page.evaluate(()=>{cfg.style='focus';openGame('427D')})
 if(!mobile){
   let a=await page.locator('#sqb8').boundingBox(),b=await page.locator('#sqd8').boundingBox();
   await page.mouse.move(a.x+20,a.y+22);await page.mouse.down();await page.mouse.move(b.x+18,b.y+18,{steps:6});await page.mouse.up();
   await page.waitForFunction(()=>game.active);assert.equal(await page.evaluate(()=>game.turns[0].u),'b8d8');
   await page.locator('#sqd5').focus();await page.keyboard.press('Enter');await page.keyboard.press('ArrowLeft');await page.keyboard.press('ArrowUp');await page.keyboard.press('Enter');
   await page.waitForFunction(()=>game.active);assert.equal(await page.evaluate(()=>game.turns[1].u),'d5c6');console.log('drag and keyboard OK')
 }
 assert.deepEqual(errors,[]);console.log('OK')
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exit(1)})
