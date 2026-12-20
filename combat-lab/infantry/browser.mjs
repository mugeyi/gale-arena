import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {once} from 'node:events'
import {assets} from './server.mjs'
import {serve} from '../serve.mjs'
import {meta,outputDirectory,hash,sha,save,check} from './identity.mjs'

const [dir,poses]=process.argv.slice(2)
const out=outputDirectory('web')
const app=assets(dir,poses),server=serve(0,app)
await once(server,'listening')
const best=app.data.results,errors=[],shots={},verified=[],times=[]
const url='http://127.0.0.1:'+server.address().port+'/'
let browser
try{
  browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11']})
  const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true})
  page.on('pageerror',e=>{errors.push(e.message);console.error(e)})
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text())}})
  const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  const snap=async name=>{
    await settle()
    shots[name]=sha(await page.screenshot({path:join(out,name+'.png'),fullPage:true}))
  }
  const pick=async (key,i=0)=>{
    await page.selectOption('#case',key)
    if(i)await page.selectOption('#action',String(i))
    await page.waitForFunction(id=>document.querySelector('#field').dataset.ready===id,key+'.'+i+'.window')
  }
  const read=async()=>{
    const promise=page.waitForEvent('download')
    await page.click('#save')
    const file=await promise
    return JSON.parse(readFileSync(await file.path(),'utf8'))
  }
  const match=async(key,index=0,mode='window')=>{
    const d=await read()
    const row=best.rows.find(r=>r.key===key&&r.i===index)
    assert.equal(d.build,meta.build)
    assert.equal(d.table,best.table)
    assert.deepEqual([d.key,d.index,d.mode],[key,index,mode])
    const c=best.cases[key]??best.captains[key]
    assert.deepEqual(d.input,c.input)
    assert.equal(d.report,c.hash,'browser report '+key)
    if(row){
      assert.deepEqual(d.result.A,row.results.A)
      for(const m of ['window','instant','locked','early'])for(const k of ['B','C'])
        assert.deepEqual(d.result[m][k],row.results[m][k],key+' '+index+' '+m+' '+k)
      assert.deepEqual(d.edge,row.results[mode].edge)
    }else assert.deepEqual(d.result.A,d.witness.A)
    assert.deepEqual(d.witness,app.data.poses.rows.find(r=>r.key===key&&r.i===index))
    verified.push({key,index,t:d.t,mode,hash:d.report,results:hash(d.result)})
    return d
  }
  await page.goto(url+'#shaft.0.window',{timeout:60000})
  await page.waitForFunction(()=>document.querySelector('#load').hidden||
    document.querySelector('#load').innerText.includes('失败'),null,{timeout:50000})
  assert(await page.isHidden('#load'),await page.innerText('#load'))
  await snap('shaft')
  await match('shaft')
  await page.click('#cards .b')
  assert.equal((await read()).t,7)
  await page.click('#lens [data-view=side]')
  await page.click('[name=body]')
  await page.click('[name=shield]')
  await page.click('[name=range]')
  await snap('channel')
  await page.click('[name=range]')
  await page.click('[name=body]')
  await page.click('[name=shield]')
  await pick('variants',1)
  await page.click('[name=edge]')
  await page.click('#cards .c')
  await snap('sword')
  for(const m of ['instant','early','locked','window']){
    await page.click('[data-mode='+m+']')
    await match('variants',1,m)
  }
  await page.selectOption('#action','5')
  await page.click('#witness')
  await snap('press')
  await match('variants',5)
  await pick('edgeC')
  await page.click('[data-mode=locked]')
  await match('edgeC',0,'locked')
  await snap('locked')
  await page.click('#anchor')
  await page.click('[data-shift="-.0625"]')
  const a=await read()
  assert.equal(a.t,a.window.w-.0625)
  await page.mouse.move(520,390)
  await page.mouse.down()
  await page.mouse.move(630,355,{steps:5})
  await page.mouse.up()
  await page.mouse.wheel(0,-100)
  await settle()
  assert.deepEqual((await read()).result,a.result)
  for(const rate of ['.1','.25','.5','1']){
    await page.selectOption('#rate',rate)
    await page.locator('#time').evaluate(x=>{x.value=-3;x.dispatchEvent(new Event('input'))})
    await page.click('#play')
    await page.waitForFunction(()=>document.getElementById('time').valueAsNumber> -3)
    if((await page.innerText('#play')).includes('暂停'))await page.click('#play')
    const d=await match('edgeC',0,'locked')
    await page.waitForTimeout(100)
    assert.equal(d.t,(await read()).t)
    times.push([rate,d.t])
  }
  await page.click('#help')
  assert(await page.isVisible('#guide'))
  await page.click('#guide button')
  await pick('mounted')
  await snap('mounted')
  await match('mounted')
  await pick('dismounted')
  await snap('foot')
  await match('dismounted')
  await pick('trading',2)
  await page.click('#witness')
  await snap('return')
  await page.setViewportSize({width:393,height:852})
  await snap('phone')
  const overflow=await page.evaluate(()=>document.body.scrollWidth-innerWidth)
  assert.equal(overflow,0)
  await page.setViewportSize({width:1320,height:790})
  for(const key of Object.keys(best.cases)){
    await pick(key)
    await match(key)
  }
  for(const [key,i] of [['lost',1],['depth',4],['both',5],['twoRows',21],['mixed',2],['variants',4],['dismounted',2]]){
    await pick(key,i)
    await match(key,i)
  }
  await page.goto(url+'#far.0.early')
  await page.waitForFunction(()=>document.querySelector('#field').dataset.ready==='far.0.early')
  await match('far',0,'early')
  const gpu=await page.evaluate(()=>{
    const gl=document.getElementById('stage').getContext('webgl2')
    const ext=gl.getExtension('WEBGL_debug_renderer_info')
    return ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown'
  })
  assert.deepEqual(errors,[])
  assert.equal((await fetch(url+'sim.js')).status,200)
  for(const f of ['lab.json','package.json','combat-lab/infantry/check.mjs','WEAPONS-V4.md'])assert.equal((await fetch(url+f)).status,404)
  check()
  save(out,'browser.json',{manifest:app.manifest,edge:browser.version(),gpu,shots,verified,times,errors,overflow})
  console.log(app.manifest.build,verified.length,times,gpu)
}finally{
  await browser?.close()
  server.close()
}
