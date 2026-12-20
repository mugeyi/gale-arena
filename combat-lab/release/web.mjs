import {chromium} from 'playwright'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {root,load,meta,out,hash,sha,run,record,score,trials,mirror,difference,runner} from './where.mjs'
import {viewer} from './viewer.mjs'
const {app,serve}=await viewer(root)
const save=out('web'),server=serve(0,app)
await once(server,'listening')
const base='http://127.0.0.1:'+server.address().port+'/',errors=[],checks=[],shots={}
let browser
try{
  const manifest=app.manifest
  for(const [path,digest] of Object.entries(manifest.files)){
    const response=await fetch(base+path)
    assert.equal(sha(new Uint8Array(await response.arrayBuffer())),digest,path)
  }
  for(const path of ['trial.json','sixth.json','original-sim.js','combat-lab/balance/pack.mjs','combat-lab/converge/pack.mjs','combat-lab/converge/audit.js'])
    assert.equal((await fetch(base+path)).status,404)
  assert.equal((await fetch(base,{method:'POST'})).status,404)
  browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11']})
  const p=await browser.newPage({viewport:{width:1440,height:1030},acceptDownloads:true})
  p.setDefaultTimeout(24000)
  p.on('pageerror',e=>{console.log(e.stack);errors.push(e.message)})
  p.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
  p.on('response',e=>{if(e.status()>=400)errors.push(e.url())})
  const draw=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  const photo=async key=>{
    await draw()
    const bytes=await p.screenshot({fullPage:true})
    save(key+'.png',bytes)
    shots[key]=sha(bytes)
  }
  const compare=async(key,left='J',right='K',flip=false)=>{
    const route=[key,left,right,+flip].join('.')
    await p.waitForFunction(r=>document.querySelector('#fields').dataset.ready===r,route)
    await draw()
    assert.deepEqual(errors,[])
    const ready=p.waitForEvent('download')
    await p.click('#save')
    const data=JSON.parse(readFileSync(await (await ready).path()))
    const input=flip?mirror(trials[key].input):trials[key].input
    const runs=[left,right].map(v=>run(input,v))
    const plain=x=>JSON.parse(JSON.stringify(x))
    assert.deepEqual(data.input,plain(input))
    assert.equal(data.build,meta.build)
    assert.equal(data.format,'field-trial/10')
    assert.deepEqual(data.delta,difference(...runs))
    assert.deepEqual(data.scores,plain(runs.map(score)))
    const records=runs.map(r=>({...record(r),hash:hash(r.report)}))
    if(hash(data.runs)!==hash(records)){
      for(const i of [0,1])for(const k of Object.keys(records[i])){
        if(hash(data.runs[i][k])!==hash(records[i][k])){
          const a=JSON.stringify(data.runs[i][k]),z=JSON.stringify(records[i][k])
          let j=0;while(a[j]===z[j]&&j<a.length)j++
          throw Error([route,i,k,j,a.slice(j-40,j+55),z.slice(j-40,j+55)].join('/'))
        }
      }
    }
    checks.push({route,t:data.t,scores:hash(data.scores),records:hash(records)})
    return data
  }
  await p.goto(base)
  assert((await p.locator('header').textContent()).includes('第十轮'))
  await compare('bash10')
  assert((await p.locator('#version').textContent()).includes('LAB 10'))
  await p.selectOption('#case','loftLine')
  await compare('loftLine')
  await photo('loftLine')
  const gpu=await p.evaluate(()=>{const gl=document.querySelector('.scene').getContext('webgl2')
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)})
  await p.click('#zero');await p.check('#liveStats');await draw()
  assert.equal(await p.locator('.score').last().locator('b').nth(1).textContent(),'0 / 0')
  await p.selectOption('#speed','.1')
  await p.click('#play')
  await p.evaluate(async()=>{for(let i=0;i<10;i++)await new Promise(requestAnimationFrame)})
  await p.click('#play')
  assert((await compare('loftLine')).t>0)
  await p.selectOption('#faction','1')
  await p.locator('.pulse').last().click()
  const half=(await compare('loftLine')).t
  assert(half>17&&half<21)
  await p.locator('.pin').last().locator('button').last().click()
  assert.equal((await compare('loftLine')).t,38)
  await p.uncheck('#liveStats');await p.selectOption('#faction','0')
  await p.click('#flip');await compare('loftLine','J','K',true)
  await p.click('#flip');await p.click('#guide');await p.keyboard.press('Escape')
  for(const [key,l] of [['bash10','two10'],['thrust10','two10'],['closeFiles','gap10'],['runWall10','wall10'],
    ['pairWall'],['columnRide','ride10'],['shutLine','free10'],['changeLance'],['allFive']]){
    await p.click('[data-key="'+key+'"]')
    await compare(key,l)
    await photo(key)
  }
  await p.selectOption('#focus',{index:1});await p.selectOption('#lens','high')
  await p.check('#all')
  await p.locator('#logs div').last().locator('button').nth(3).click()
  await p.uncheck('#proxy');await p.check('#proxy')
  await p.check('#trail');await draw();await p.uncheck('#trail')
  await p.uncheck('#all')
  for(const key of ['loseHorse','captains','loseBow','switchRider','switchBow','footLancer','footRider','footSidearm','footArcher','spearLord','swordDown','packed','twoWaves','oneLeft','shiftRow','lowVolley','horseAway','crossRide','opposed','horseSide','slantBow','stopBow','bothHeavy','softHit','earlyHeavy','unseat','posthumous','rideThrough','mixed','screen','duel','short','wingFive']){
    await p.selectOption('#case',key)
    await compare(key)
  }
  await p.selectOption('#case','changeLance')
  await p.click('#flip');await compare('changeLance','J','K',true)
  await p.click('#flip');await compare('changeLance')
  await p.selectOption('#case','archGap')
  await p.selectOption('section:first-child select','A')
  await compare('archGap','A')
  await p.setViewportSize({width:390,height:844});await draw()
  assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth))
  await photo('mobile')
  assert.deepEqual(errors,[])
  save('browser.json',{build:meta.build,runner,viewer:manifest.viewer,app:manifest.build,resources:Object.keys(manifest.files).length,
    browser:browser.version(),gpu,checks,errors,shots})
  console.log(checks.length,gpu,manifest.build)
}finally{
  await browser?.close()
  server.close()
}
