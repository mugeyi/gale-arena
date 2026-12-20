import {chromium} from 'playwright'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {assets} from './server.mjs'
import {serve} from '../serve.mjs'
import {meta,sha,hash,out} from './identity.mjs'
import {trials,mirror} from './cases.js'
import {run,record,difference} from './run.js'

const save=out('web'),app=assets(),server=serve(0,app)
await once(server,'listening')
const url='http://127.0.0.1:'+server.address().port+'/'
let browser
const shots={},checks=[],errors=[]
try{
  const resources=Object.entries(app.manifest.files)
  for(const [path,h] of resources)assert.equal(sha(new Uint8Array(await (await fetch(url+path)).arrayBuffer())),h)
  for(const path of ['trial.json','full-tracks.json','reference.json','original-sim.js','combat-lab/trial/pack.mjs'])
    assert.equal((await fetch(url+path)).status,404)
  assert.equal((await fetch(url,{method:'POST'})).status,404)
  browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11']})
  const page=await browser.newPage({viewport:{width:1440,height:950},acceptDownloads:true})
  page.setDefaultTimeout(15000)
  page.on('pageerror',e=>{errors.push(e.message);console.error(e)})
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text())}})
  const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  const shot=async key=>{
    await settle()
    const bytes=await page.screenshot({fullPage:true})
    shots[key]=sha(bytes)
    save(key+'.png',bytes)
  }
  const match=async(key,l,r,flip=false)=>{
    const route=[key,l,r,+flip].join('.')
    await page.waitForFunction(v=>document.getElementById('fields').dataset.ready===v,route)
    await settle()
    const download=page.waitForEvent('download')
    await page.click('#save')
    const data=JSON.parse(readFileSync(await (await download).path()))
    assert.equal(data.build,meta.build)
    assert.equal(data.trajectory,meta.trajectory)
    assert.equal(data.key,key)
    assert.equal(data.flipped,flip)
    const input=trials[key].input
    const source=flip?mirror(input):input
    assert.deepEqual(data.input,JSON.parse(JSON.stringify(source)))
    const runs=[l,r].map(k=>run(source,k))
    const pair=runs.map(x=>({...record(x),hash:hash(x.report)}))
    assert.deepEqual(data.runs,JSON.parse(JSON.stringify(pair)),route)
    assert.deepEqual(data.delta,difference(...runs))
    checks.push({route,t:data.t,hash:hash(pair)})
    return data
  }
  await page.goto(url,{timeout:40000})
  await page.waitForFunction(()=>document.getElementById('load').hidden||document.getElementById('load').textContent.includes('失败'))
  assert(await page.isHidden('#load'),await page.innerText('#load'))
  await match('trading','A','V')
  await shot('trading')
  await page.click('#diff button:last-child')
  assert.equal((await match('trading','A','V')).t,6)
  await page.click('#zero')
  await page.selectOption('#speed','.1')
  await page.click('#play')
  const timing=await page.evaluate(async()=>{
    const field=document.querySelector('.scene'),gl=field.getContext('webgl2')
    const gpu=gl.getExtension('WEBGL_debug_renderer_info')
    const frames=[]
    for(let i=0;i<25;i++)frames.push(await new Promise(r=>requestAnimationFrame(r)))
    return {fps:24000/(frames.at(-1)-frames[0]),gpu:gpu?gl.getParameter(gpu.UNMASKED_RENDERER_WEBGL):null}
  })
  await page.click('#play')
  assert((await match('trading','A','V')).t>0)
  await page.click('#guide')
  assert(await page.isVisible('#help'))
  await page.keyboard.press('Escape')
  await page.selectOption('section:first-child select','slow')
  await page.click('#contact')
  await match('trading','slow','V')
  for(const [key,l,r] of [['crossPike','turn','V'],['short','long','V'],['shaft','A','V'],
    ['answer','plain','V'],['retire','long','V'],['lineFight','V','predict']]){
    await page.click('[data-key="'+key+'"]')
    await match(key,l,r)
    if(key==='crossPike'){
      await page.check('#trail')
      await page.click('#flip')
      await match(key,l,r,true)
      await page.click('#flip')
      await page.uncheck('#trail')
    }
    await shot(key)
  }
  await page.selectOption('#case','lines')
  await page.selectOption('section:first-child select','A')
  await page.selectOption('section:last-child select','V')
  await page.selectOption('#focus',{index:2})
  await page.selectOption('#lens','high')
  await page.check('#all')
  await page.click('#logs div:nth-child(2) button:nth-child(3)')
  await page.uncheck('#proxy')
  await page.check('#proxy')
  await match('lines','A','V')
  for(const key of ['mixed','cancel','fatal','through','late','early','front','lines']){
    await page.selectOption('#case',key)
    await settle()
    await match(key,'A','V')
  }
  await page.setViewportSize({width:390,height:844})
  await settle()
  assert(await page.evaluate(()=>document.body.scrollWidth<=innerWidth))
  await shot('phone')
  assert.deepEqual(errors,[])
  const result={build:meta.build,browser:browser.version(),app:app.manifest.build,resources:resources.length,
    shots,checks,errors,timing}
  save('browser.json',result)
  console.log(checks.length,resources.length,result.browser,timing)
}finally{
  await browser?.close()
  server.close()
}
