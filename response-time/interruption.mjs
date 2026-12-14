// From an OpenChessCoach checkout with npm ci, npm run build and Playwright browsers installed.
// node /path/to/interruption.mjs chromium
// Results contain timings and the move on the public sample. No storage states are exported.
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const [browser] = process.argv.slice(2)
assert(['chromium','webkit'].includes(browser))
const root=process.cwd()
const fromRoot = file => pathToFileURL(resolve(root,file)).href
const lib = await import(fromRoot('node_modules/playwright/index.mjs'))
const {playUci} = await import(fromRoot('packages/shared/src/chess.ts'))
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
 console.log(JSON.stringify({browser,version:engine.version(),node:process.version,checks:doctor.checks.length,depth:10,viewport:[393,659,3]}))
 for(const test of ['saved','dismissed','delayed']){
  step=test+' setup'
  const ctx=await engine.newContext({...config,storageState:state,serviceWorkers:'block'})
  const page=await ctx.newPage()
  page.setDefaultTimeout(18_000)
  let release
  const pause=new Promise(resolve=>{release=resolve})
  let calls=0,errors=0
  page.on('pageerror',()=>errors++)
  const worker='**/engine/stockfish-18-lite-single.js*'
  await ctx.route(worker,async route=>{calls++;await pause;await route.continue().catch(()=>{})})
  const button=name=>page.getByRole('button',{name,exact:true})
  try{
   await page.goto(app.url+'/#/review/1?view=score')
   const wait=fen=>page.locator('[data-fen="'+fen+'"]:visible').first().waitFor()
   const read=()=>page.locator('.board[data-fen]:visible').first().getAttribute('data-fen')
   await wait(first)
   await button('Review options').waitFor()
   const uci=test==='saved'?'a3b4':'h2h3'
   const next=playUci(first,uci).fenAfter
   const captures=playUci(next,'e4f3').fenAfter
   const tap=square=>button(new RegExp('^'+square+',')).tap()
   await tap(uci.slice(0,2))
   const t0=performance.now()
   await tap(uci.slice(2))
   await wait(next)
   step=test+' suspended'
   if(test==='saved'){
    await wait(captures)
    const beforeRelease=Math.round(performance.now()-t0)
    assert(calls>0 && beforeRelease<11_000)
    release()
    console.log(JSON.stringify({test,loads:calls,unblockedAtMs:beforeRelease,replyWhileHeld:true}))
   }else if(test==='dismissed'){
    await button('Back to Review').tap()
    await wait(first)
    assert(calls>0)
    release()
    await page.waitForTimeout(2200)
    assert.equal(await read(),first)
    assert.equal(await page.getByRole('switch',{name:'Auto reply'}).count(),0)
    console.log(JSON.stringify({test,loads:calls,stillInReview:true}))
   }else{
    const get=button('Get reply')
    await get.waitFor()
    const waited=Math.round(performance.now()-t0)
    assert(calls>0 && waited>=11_500)
    assert.equal(await read(),next)
    step=test+' retry'
    const note=(await page.locator('body').innerText()).includes('No reply came through')
    release()
    await page.waitForTimeout(2200)
    assert.equal(await read(),next)
    await get.tap()
    await wait(captures)
    await button('Your line, 11… exf3').waitFor()
    console.log(JSON.stringify({test,loads:calls,unblockedAtMs:waited,note,lateMoveDiscarded:true,oneReplyAfterRequest:true}))
   }
   assert.equal(errors,0)
  }finally{
   release()
   await ctx.close()
  }
 }
 step='saved records'
 assert.deepEqual(cmd('db','get','reviews'),before)
 assert.deepEqual(cmd('db','get','coach_calls'),calls)
 console.log(JSON.stringify({unchanged:true}))
} catch(error) {
 console.error('Check failed',browser,step,error.name,error.stack?.match(/interruption\.mjs:\d+:\d+/g)?.[0]||'')
 process.exitCode=1
} finally {
 await engine?.close()
 cmd('cleanup')
}
