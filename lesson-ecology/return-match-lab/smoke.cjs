const {webkit,chromium}=require("playwright")
const {resolve}=require("node:path"), {pathToFileURL}=require("node:url");
const assert=require('node:assert/strict')
async function main(){
 const browser=await (process.env.ENGINE==='chrome'?chromium:webkit).launch({headless:true});
 let errors=[];
 try{
 const mobile=process.env.ENGINE!=='chrome';
 const page=await browser.newPage({isMobile:mobile,hasTouch:mobile,viewport:mobile?{width:393,height:659}:{width:1280,height:800},deviceScaleFactor:mobile?3:1});
 page.setDefaultTimeout(6000)
 page.on("pageerror",e=>{console.error("ERR",e.message);errors.push(e.message)})
 page.on("request",req=>{if(!req.url().startsWith("file:"))errors.push(req.url())});
 await page.goto(pathToFileURL(resolve("return-match.html")).href)
 const snap=async(name)=>{
    await page.waitForTimeout(230); console.log(name,await page.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.scrollHeight,...['board','notes','actions'].map(id=>{const r=document.getElementById(id).getBoundingClientRect();return [r.x,r.y,r.width,r.height]})]));
    await page.screenshot({path:process.env.ENGINE+'-'+name+'.png',scale:'css'})
 };
 const choose=async selector=>{await (mobile?page.tap(selector):page.click(selector))};
 const move=async u=>{
   await choose('#sq'+u.slice(0,2));await choose('#sq'+u.slice(2,4));await page.waitForFunction(()=>game.active||game.closed)
   console.log('move',u,await page.evaluate(()=>[game.key,game.ledger,game.closed]))
 };
 await snap("start");
 await choose('#observeCard');await snap('intro');await choose('#observeCard')
 await move("b8d8");await move("d5c6");await move("d6d7");await snap("draw");
 assert.equal(await page.evaluate(()=>game.value),0);
 await choose('#observeCard');await snap('flipD');await choose('[data-flip="W"]');await page.waitForTimeout(220);await snap("flipW");
 await choose('#next');assert.equal(await page.evaluate(()=>game.key),'427W')
 await move("b8d8");await move("d6d7");await move("c6c7");await snap("win");
 assert.equal(await page.evaluate(()=>game.value),1)
 await choose('#configure');await snap("options");await page.selectOption('#position','earlyD');await choose('#apply');await move("b1b8");await move("b8d8");await move("d5c6")
 console.log("early",await page.evaluate(()=>game.fact));await snap("early")
 await choose('#configure');await page.selectOption('#position','earlyD');await choose('#apply');await move("d5c6");assert.equal(await page.evaluate(()=>game.route),-1)
 await choose('#configure');await page.selectOption('#position','427W');await choose('#apply');
 await move("b8d8");await move("c6b6");await move("b6b7");await snap("miss");
 await choose('#next');assert.equal(await page.evaluate(()=>game.key),'427K');await snap('bare')
 await move("d6d7");await move("c6c7");await choose("#sqd7");await choose("#sqd8");await snap("promote");await choose('#promotions button[aria-label="Promote to queen"]');await snap("promotion");
 assert.equal(await page.evaluate(()=>game.value),1);assert.deepEqual(errors,[]);console.log('OK')
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exit(1)})
