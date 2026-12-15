import {chromium,webkit} from 'playwright'
import assert from 'node:assert/strict'
// Run beside the OpenChessCoach package.json, against the four-game demo.
const [base,dim='393x659x3',variant='hosted']=process.argv.slice(2)
assert.ok(base, 'Supply the sample URL ending in /c/')
const origin = new URL(base)
assert.equal(origin.pathname.replace(/\/$/, ''),'/c')
assert.ok(['127.0.0.1','localhost','openchesscoach-compare.karmicinjustice.chatgpt.site'].includes(origin.hostname))
assert.ok(['390x844','1280x800','393x659x3'].includes(dim))
const [width,height,dpr=1]=dim.split('x').map(Number), mobile=width<960
const browser=await (dpr===3?webkit:chromium).launch()
const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:dpr,isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'})
p.setDefaultTimeout(12000)
const errors=[]
p.on('pageerror',e=>errors.push(e.name))
const by=(role,name)=>p.getByRole(role,{name,exact:typeof name==='string'})
const btn=n=>by('button',n)
const act=q=>mobile?q.tap():q.click()
const click=n=>act(btn(n))
const text=s=>p.getByText(s,{exact:true}).first().waitFor()
const menu=async n=>{await click('Review options');await act(by('menuitem',n))}
const practise=()=>mobile?menu('Practice'):act(by('link','Practice'))
const start=async id=>{
 await p.goto(origin.origin+'/c/#/review/'+id+'?view=score')
 await btn('Review options').waitFor()
}
const pressMove=async uci=>{for(const at of [uci.slice(0,2),uci.slice(2,4)])await click(new RegExp('^'+at+','))}

try{
 await start(1)
 await practise();await click('Test a reply');await click('The king had to move.')
 await pressMove('f8f7');await text('You showed the move')
 await click('For another day');await click('Save here')
 await btn('Forget this record').waitFor();await click('Back to Review');await btn('Review options').waitFor()
 await start(2)
 const result=[]
 const capture=()=>p.evaluate(()=>{
    window.sample={first:null,goal:null,frames:0,clicks:0,appearedAt:null,generic:null,click:null,ys:[]}
    const data=window.sample
    const isGeneric=()=>{
      const a=document.querySelector('.learn .invitation .start')
      return a?.textContent.trim().startsWith('Test a reply') && getComputedStyle(a).visibility==='visible'
    }
    const otherButton=()=>document.querySelector(window.innerWidth<865 ? '.learn nav a.entry' : '.learn a.next')?.getBoundingClientRect().top
    const pos=()=>{const y=otherButton();if(Number.isFinite(y))data.ys.push(Math.round(y))}
    const exposed=()=>{
      const btn=document.querySelector('.learn .invitation button.start')
      if(!btn||btn.disabled)return false
      const {x,y,width,height}=btn.getBoundingClientRect()
      return btn.contains(document.elementFromPoint(x+width/2,y+height/2))
    }
    const record=()=>{
      const b=document.querySelector('.learn .invitation .start')
      if (b) {
        data.first??=performance.now()
        if (isGeneric())data.generic??=performance.now()
        if (b.textContent.trim().startsWith('Play as Black')){data.goal=performance.now();observe.disconnect()}
      }
    }
    const observe=new MutationObserver(record)
    observe.observe(document.body,{childList:true,subtree:true,characterData:true})
    const inspect=()=>{
      if(data.goal) return
      pos()
      if(isGeneric()){data.frames++;if(exposed())data.clicks++;data.appearedAt??=performance.now()}
      requestAnimationFrame(inspect)
    }
    document.addEventListener('click',function track(evt){
      if(evt.target.closest('a,button')?.textContent.trim()==='Practice'){
        data.click=performance.now()
        document.removeEventListener('click',track,true)
        requestAnimationFrame(inspect)
      }
    },true)
 })
 const sample=async(test,k)=>{
    await capture()
    await practise()
    await btn('Play as Black').waitFor()
    const got=await p.evaluate(()=>{const z=window.sample;const lower=document.querySelector(window.innerWidth<865 ? '.learn nav a.entry' : '.learn a.next');z.ys.push(Math.round(lower.getBoundingClientRect().top));return z})
    assert(got.first!==null&&got.goal!==null&&got.click!==null)
    result.push({test,k,frames:got.frames,hits:got.clicks,shift:Math.max(...got.ys)-Math.min(...got.ys),generic:got.generic==null?0:Math.round(got.goal-got.generic),click:got.click==null?null:Math.round(got.goal-got.click)})
    await click('Back to Review')
    await btn('Review options').waitFor()
 }
 for(let i=0;i<8;i++)await sample('warm',i)
 if(mobile && dpr===1) {
    const cdp=await p.context().newCDPSession(p)
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:4})
    for(let i=0;i<8;i++)await sample('4x CPU',i)
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:1})
 }
 for(const test of ['warm','4x CPU']) {
  const all=result.filter(row=>row.test===test)
  if(!all.length)continue
  const counts=all.map(row=>row.frames)
  const times=all.map(row=>row.generic).sort((a,b)=>a-b)
  console.log(dim,variant,test,JSON.stringify({n:all.length,hits:all.filter(row=>row.hits).length,shift:all.filter(row=>row.shift).length,px:Math.max(...all.map(row=>row.shift)),oneOrMore:counts.filter(n=>n>0).length,peakFrames:Math.max(...counts),times,peakDelay:Math.max(...all.map(row=>row.click||0))}))
 }
 assert.equal(errors.length,0)
}catch(e){
 console.log('Failed',dim,e.name,e.message.split('\n')[0].replace(/https?:\/\/\S+/g,'[instance]').slice(0,114))
 console.log('Location',String(e.stack).split('\n').findLast(x=>x.includes('measure-practice.mjs:'))?.slice(-37))
 process.exitCode=1
}finally{await browser.close()}
