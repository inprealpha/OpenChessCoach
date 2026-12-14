// From an OpenChessCoach checkout with npm ci, npm run build and Playwright browsers installed.
// node /path/to/replay.mjs chromium 6
// Results contain timings and the move on the public sample. No storage states are exported.
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const [browser, count='6'] = process.argv.slice(2)
assert(['chromium','webkit'].includes(browser) && /^[1-9]\d?$/.test(count))
const root=process.cwd()
const fromRoot = file => pathToFileURL(resolve(root,file)).href
const lib = await import(fromRoot('node_modules/playwright/index.mjs'))
const {playUci,legalMoves} = await import(fromRoot('packages/shared/src/chess.ts'))
const env = {...process.env}
const dir=mkdtempSync(join(tmpdir(),'response-'))
env.CHESS_COACH_VERIFY_DIR=join(dir,'verify')
env.CHESS_COACH_EVIDENCE_DIR=join(dir,'evidence')
const run = (file, ...args) => {
 const r=spawnSync(process.execPath,['packages/backend/src/'+file+'.ts',...args],{cwd:root,env,encoding:'utf8',maxBuffer:8*1024*1024})
 if (r.status!==0) throw Error('Disposable app command did not succeed')
 return JSON.parse(r.stdout)
}
const app = run('verify/launch')
const cmd = (...args) => run('coachctl/main',...args,'--run',app.runId)
const first = 'r1bq1rk1/ppp2ppp/2n5/8/1bBPp3/P4N2/1P3PPP/R1BQ1RK1 w - - 0 11'
const config = {viewport:{width:393,height:659},deviceScaleFactor:3,isMobile:true,hasTouch:true,locale:'en-US',timezoneId:'UTC',reducedMotion:'reduce'}
let engine,step='startup'
try {
 const doctor=cmd('doctor')
 assert(doctor.healthy)
 assert.equal(cmd('review','--game','1').positionsGraded,49)
 const before=cmd('db','get','reviews'), calls=cmd('db','get','coach_calls')
 engine=await lib[browser].launch()
 const context=await engine.newContext(config)
 const paired=await context.newPage()
 await paired.goto(app.pairUrl)
 await paired.getByRole('navigation',{name:'Main menu'}).waitFor()
 const state=await context.storageState({indexedDB:true})
 await context.close()
 console.log(JSON.stringify({browser,version:engine.version(),node:process.version,checks:doctor.checks.length,count:Number(count),depth:10,viewport:[393,659,3]}))
 for (let round=0;round<Number(count);round++){
  const probes=['a3b4','h2h3']
  if (round%2) probes.reverse()
  for (const uci of probes){
   step='load'
   const ctx=await engine.newContext({...config,storageState:state})
   const page=await ctx.newPage()
   page.setDefaultTimeout(18000)
   let errors=0
   page.on('pageerror',()=>{errors++})
   await page.goto(app.url+'/#/review/1?view=score')
   const start=page.locator('[data-fen="'+first+'"]:visible').first()
   await start.waitFor()
   await page.getByRole('button',{name:'Review options',exact:true}).waitFor()
   await page.evaluate(()=>document.fonts.ready)
   const next=playUci(first,uci).fenAfter
   const replies=new Map(legalMoves(next).map(move=>[playUci(next,move).fenAfter,move]))
   const tap=square=>page.getByRole('button',{name:new RegExp('^'+square+',')}).tap()
   for(const attempt of ['first','retry']){
    step=attempt+' '+uci
    await start.waitFor()
    await tap(uci.slice(0,2))
    await page.evaluate(({first,next})=>{
     window.probe=new Promise(resolve=>{
      let start,player
      function arm(){
       start=performance.now()
       const timer=setTimeout(()=>{watch.disconnect(); resolve({timeout:true})},15500)
       const watch=new MutationObserver(()=>{
        const b=Array.from(document.querySelectorAll('.board[data-fen]')).find(node=>node.getBoundingClientRect().width>0)
        if(!b || b.dataset.fen===first)return
        if(b.dataset.fen===next){
         player??=performance.now()-start
         return
        }
        const reply=performance.now()-start
        const last=b.dataset.fen
        watch.disconnect()
        requestAnimationFrame(()=>requestAnimationFrame(()=>{
         clearTimeout(timer)
         resolve({player,reply,frame:performance.now()-start,last})
        }))
       })
       watch.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-fen']})
      }
      window.addEventListener('pointerup',arm,{capture:true,once:true})
      setTimeout(()=>{if(start===undefined)resolve({missingEvent:true})},5000)
     })
    },{first,next})
    await tap(uci.slice(2))
    const result=await page.evaluate(()=>window.probe)
    if(result.timeout||result.missingEvent)throw Error('Missing reply')
    const reply=replies.get(result.last)
    assert(reply)
    if(uci==='a3b4')assert.equal(reply,'e4f3')
    assert(result.player>=0&&result.reply>=result.player&&result.frame>=result.reply)
    await page.getByRole('button',{name:/^Your line, 11… /}).waitFor()
    assert.equal(errors,0)
    const ms=x=>Math.round(x*10)/10
    console.log(JSON.stringify({round:round+1,uci,attempt,reply,player:ms(result.player),opponent:ms(result.reply),frame:ms(result.frame)}))
    if (attempt==='first') await page.getByRole('button',{name:'Retry',exact:true}).tap()
   }
   await ctx.close()
  }
 }
 step='saved records'
 assert.deepEqual(cmd('db','get','reviews'),before)
 assert.deepEqual(cmd('db','get','coach_calls'),calls)
 console.log(JSON.stringify({unchanged:true}))
} catch(error) {
 console.error('Check failed',browser,step,error.name,error.stack?.match(/replay\.mjs:\d+:\d+/g)?.[0]||'')
 process.exitCode=1
} finally {
 await engine?.close()
 cmd('cleanup')
}
