import { chromium } from 'playwright'
import { join, resolve } from 'node:path'
import { mkdirSync,writeFileSync,readFileSync } from 'node:fs'
import { once } from 'node:events'
import { snapshot,serve } from './serve.mjs'
import { create,setup,catalog } from './cases.js'
import { report,step } from '../sim.js'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
const sha=data=>createHash('sha256').update(data).digest('hex')
const hash=obj=>sha(JSON.stringify(obj))
const folder=resolve('.experiments','combat-lab-web-'+Date.now())
mkdirSync(folder)
console.log(folder)
const assets=snapshot(),server=serve(0,assets)
await once(server,'listening')
let browser
try{
  browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11']})
  const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true})
  const errors=[],shots={},checks=[],pairs=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e)})
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
  page.on('console',m=>{if(m.type()==='error')console.error(m.text())})
  const url='http://127.0.0.1:'+server.address().port+'/'
  await page.goto(url,{timeout:60000})
  await page.waitForFunction(()=>document.getElementById('load').hidden ||
    document.getElementById('load').textContent.includes('未能'),null,{timeout:40000})
  const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
  const text=id=>page.locator('#'+id).innerText()
  const click=async selector=>{await page.locator(selector).click();await settle()}
  const select=async key=>{await page.selectOption('#case',key);await settle()}
  const snap=async name=>{
    const data=await page.screenshot({path:join(folder,name+'.png')})
    shots[name]=sha(data)
    console.log(name,await text('time'),await text('action'),await text('note'))
  }
  await settle()
  await snap('wall')
  assert(await page.locator('#load').isHidden(),await text('load'))
  await select('sabre')
  await click('#anchors button:nth-child(2)')
  await click('[data-mode=raw]')
  await snap('raw')
  await click('[data-mode=cal]')
  await snap('calibrated')
  assert.match(await text('action'),/右腕校准/)
  // UI compares the same two instants in each mode. A maximum over the
  // entire corrected step can be located elsewhere and is checked by Node.
  assert.match(await text('delta'),/原始 1202\.8 mm.*校准/)
  await click('#events button:nth-last-child(2)')
  assert.match(await text('note'),/39.1 cm/)
  await click('#layers input[name=shield]')
  await snap('shield')
  await select('bow')
  await snap('arrow')
  assert.match(await text('timing'),/尾帧 \+1/)
  await click('[data-mode=raw]')
  assert.match(await text('timing'),/飞箭 0/)
  await click('[data-mode=cal]')
  await page.setViewportSize({width:1280,height:720})
  await select('shaft')
  await click('#layers input[name=body]')
  await click('#layers input[name=range]')
  await settle()
  await snap('shaft')
  await page.setViewportSize({width:393,height:852})
  await settle()
  await page.screenshot({path:join(folder,'phone.png'),fullPage:true})
  assert.equal(await page.evaluate(()=>document.body.scrollWidth-innerWidth),0)
  await page.setViewportSize({width:1350,height:840})
  await settle()
  if(!process.argv.includes('--preview')){
    const save=async()=>{
      const download=page.waitForEvent('download')
      await page.click('#export')
      const local=await download
      const data=JSON.parse(readFileSync(await local.path(),'utf8'))
      const b=create(data.input)
      while(b.tick<data.readings.tick&&!b.result)step(b)
      assert.equal(hash(report(b)),hash(data.state),data.key)
      assert.equal(data.manifest.build,assets.manifest.build)
      checks.push([data.key,data.t,data.calibrated,hash(data.state)])
      return data
    }
    await select('sabre')
    await click('#anchors button:nth-child(2)')
    const a=await save()
    await page.keyboard.press('BracketRight')
    const b=await save()
    assert(Math.hypot(...a.tip.map((x,i)=>x-b.tip[i]))<.01)
    await page.keyboard.press('a')
    const c=await save()
    await page.keyboard.press('BracketLeft')
    const d=await save()
    assert(Math.hypot(...c.tip.map((x,i)=>x-d.tip[i]))>1)
    await page.keyboard.press('a')
    await click('[data-lens=side]')
    const e=await save()
    assert(Math.hypot(...a.tip.map((x,i)=>x-e.tip[i]))<.0001)
    assert.deepEqual(a.state,e.state)
    const drag=async()=>{
      const box=await page.locator('#stage').boundingBox()
      await page.mouse.move(box.x+350,box.y+210)
      await page.mouse.down()
      await page.mouse.move(box.x+450,box.y+270,{steps:4})
      await page.mouse.up()
      await settle()
    }
    await click('#lock')
    await drag()
    const fixed=await save()
    assert.deepEqual(e.camera,fixed.camera)
    await click('#lock')
    await drag()
    const moved=await save()
    assert.notDeepEqual(e.camera,moved.camera)
    assert.deepEqual(a.state,moved.state)
    await click('[data-step="1"]')
    await click('[data-step="-.25"]')
    assert(Math.abs((await save()).t-a.t-.75)<.00001)
    const rates=[]
    for(const speed of ['.1','.25','.5','1']){
      await click('#first')
      await click('[data-rate="'+speed+'"]')
      await page.click('#play')
      await page.waitForFunction(()=>document.querySelector('#seek').valueAsNumber>0)
      await page.waitForTimeout(380)
      await page.click('#play')
      const s=await save()
      rates.push([speed,s.t])
      assert(s.t>0)
      await page.waitForTimeout(120)
      assert.equal((await save()).t,s.t)
    }
    await page.locator('#seek').evaluate(r=>{r.value=r.max;r.dispatchEvent(new Event('input'))})
    assert.equal((await save()).t,130)
    await click('#home')
    await click('#swap')
    assert.equal((await save()).id,2)
    await click('#edit')
    await page.fill('input[name=dx]','.30')
    await page.fill('input[name=yaw]','90')
    await page.fill('input[name=seed]','23')
    await click('#deploy .gold')
    const custom=await save()
    assert.deepEqual(custom.input,setup('sabre',23,.30,0,90))
    await click('#edit')
    await click('#reset')
    await click('#deploy .gold')
    assert.deepEqual((await save()).input,setup('sabre'))
    for(const key of Object.keys(catalog)){
      await select(key)
      const info=await save()
      assert.equal(info.key,key)
      assert(info.pose.length>0,key+' no active layers')
      assert.equal(info.t,catalog[key].t,key)
      if(key==='retreat')assert.match(await text('reason'),/超过/)
      if(['sabre','riderBlade'].includes(key)){
        for(let i=1;i<=3;i++){
          await click('#anchors button:nth-child('+i+')')
          const comparison=await save()
          const [before,after]=comparison.tipDeltaMetresPer384th
          assert(before>.5 && after<.01,'wrist compare '+key+' '+i)
          const readout=await text('delta')
          assert(readout.includes('原始 '+(before*1000).toFixed(1)+' mm'))
          assert(readout.includes('校准 '+(after*1000).toFixed(1)+' mm'))
          pairs.push({key,t:comparison.t,before,after})
        }
      }
    }
    await select('compact2')
    await click('#layers input[name=range]')
    await click('#layers input[name=body]')
    await click('#layers input[name=shield]')
    await click('#anchors button:last-child')
    await snap('impact')
    console.log('rates',rates,'checks',checks.length)
    const meta={manifest:assets.manifest,edge:browser.version(),gpu:await page.evaluate(()=>{
      const gl=document.getElementById('stage').getContext('webgl2')
      return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
    }),rates,checks,shots,pairs,errors}
    assert.deepEqual(errors,[])
    writeFileSync(join(folder,'result.json'),JSON.stringify(meta,null,2),{flag:'wx'})
  }
  assert.deepEqual(errors,[])
}finally{
  await browser?.close()
  server.close()
}
