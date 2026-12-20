import {chromium} from 'playwright'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {assets} from '../trial/server.mjs'
import {serve} from '../serve.mjs'
import {meta,sha,hash,out} from '../trial/identity.mjs'
import {run,record,difference} from '../trial/run.js'
import {trials,mirror} from '../trial/cases.js'
const save=out('web'),app=assets(),server=serve(0,app)
await once(server,'listening')
const root='http://127.0.0.1:'+server.address().port+'/'
const expected=JSON.parse(JSON.stringify(app.manifest))
const checks=[],errors=[],shots={}
let browser
try{
  for(const [path,h] of Object.entries(expected.files))assert.equal(sha(new Uint8Array(await (await fetch(root+path)).arrayBuffer())),h)
  for(const f of ['trial.json','fifth.json','original-sim.js','full-tracks.json','combat-lab/flight/pack.mjs'])
    assert.equal((await fetch(root+f)).status,404)
  assert.equal((await fetch(root,{method:'POST'})).status,404)
  browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11']})
  const p=await browser.newPage({viewport:{width:1440,height:990},acceptDownloads:true})
  p.setDefaultTimeout(12000)
  p.on('pageerror',e=>{console.error(e.message);errors.push(e.message)})
  p.on('console',m=>{if(m.type()==='error'){console.error(m.text());errors.push(m.text())}})
  p.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
  const settle=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  const shot=async name=>{
    await settle()
    const bytes=await p.screenshot({fullPage:true})
    shots[name]=sha(bytes)
    save(name+'.png',bytes)
  }
  const match=async(key,l='F',r='G',flipped=false)=>{
    const route=[key,l,r,+flipped].join('.')
    await p.waitForFunction(v=>document.querySelector('#fields').dataset.ready===v,route)
    await settle()
    const download=p.waitForEvent('download')
    await p.click('#save')
    const d=JSON.parse(readFileSync(await (await download).path()))
    const input=flipped?mirror(trials[key].input):trials[key].input
    assert.deepEqual(d.input,JSON.parse(JSON.stringify(input)))
    for(const [a,v] of Object.entries({key,flipped,build:meta.build,format:meta.format,bake:meta.bake,trajectory:meta.trajectory}))assert.equal(d[a],v)
    const runs=[l,r].map(j=>run(input,j)),records=runs.map(x=>({...record(x),hash:hash(x.report)}))
    assert.deepEqual(d.runs,JSON.parse(JSON.stringify(records)),route)
    assert.deepEqual(d.delta,difference(...runs))
    checks.push({route,t:d.t,hash:hash(records)})
    return d
  }
  await p.goto(root)
  await p.waitForFunction(()=>document.querySelector('#load').hidden||document.querySelector('#load').textContent.includes('失败'))
  assert(await p.isHidden('#load'),await p.innerText('#load'))
  await match('screen')
  await shot('screen')
  await p.click('#zero')
  await p.selectOption('#speed','.1')
  await p.click('#play')
  const gpu=await p.evaluate(async()=>{
    const gl=document.querySelector('.scene').getContext('webgl2')
    for(let i=0;i<12;i++)await new Promise(requestAnimationFrame)
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
  })
  await p.click('#play')
  assert((await match('screen')).t>0)
  await p.click('#contact')
  await p.click('#flip')
  await match('screen','F','G',true)
  await p.click('#flip')
  await p.click('#guide')
  await p.keyboard.press('Escape')
  for(const [key,left] of [['cover'],['rideRear','freeSeat'],['charge'],['checked','wait'],['pell','rawAim'],['riderBlade','borrow'],['unseat'],['battle']]){
    await p.click('[data-key="'+key+'"]')
    await match(key,left)
    await shot(key)
  }
  await p.selectOption('#focus',{index:1})
  await p.selectOption('#lens','high')
  await p.check('#all')
  await p.click('#logs div:nth-child(2) button:nth-child(3)')
  await p.uncheck('#proxy')
  await p.check('#proxy')
  await p.check('#trail')
  await settle()
  await p.uncheck('#trail')
  await p.selectOption('section:first-child select','A')
  await match('battle','A')
  for(const k of ['arrowSwap','offlane','bowMove','shift','opposed','sabre','rideThrough','compact2','posthumous','hurt','great','abort','lines','short','mixed','kite','tall']){
    await p.selectOption('#case',k)
    await match(k,'A')
  }
  await p.setViewportSize({width:390,height:844})
  await settle()
  assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth))
  await shot('phone')
  assert.deepEqual(errors,[])
  save('browser.json',{build:meta.build,app:expected.build,browser:browser.version(),resources:Object.keys(expected.files).length,gpu,checks,shots,errors})
  console.log(checks.length,expected.build,browser.version(),gpu)
}finally{
  await browser?.close()
  server.close()
}
