// Exercise the real spectator pages. No replacement renderer, simulation or mocked clock.
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {once} from 'node:events'
import {serve} from '../server.js'
import {startBattle,init,step,report} from '../sim.js'
import {archive,restore} from '../replay.js'
import {tournament,currentCup} from '../arena.js'
import {evidence,read,hash} from './evidence.mjs'
import {sources} from '../source-inputs.js'

const mode=process.argv[2]??'main'
const rollback=mode==='fallback'?await (await import('./fallback.mjs')).fallback():null
const save=evidence('watch-'+mode,rollback?.meta??{sources:sources(['main.js','wheel.js','cup-worker.js','server.js'])})
const server=(rollback?.serve??serve)(0)
await once(server,'listening')
const base='http://127.0.0.1:'+server.address().port+'/'
const errors=[],checks=[],shots={}
let browser,p
async function draw(){
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  assert.deepEqual(errors,[])
}
const photo=async key=>{
  await draw()
  shots[key]=save(key+'.png',await p.screenshot({fullPage:false}))
  console.log(key)
}
const download=async button=>{
  const next=p.waitForEvent('download')
  await button.click()
  return read(await (await next).path())
}
const scrub=async(id,t)=>{
  await p.locator(id).evaluate((slider,t)=>{
    slider.value=String(t)
    slider.dispatchEvent(new Event('input',{bubbles:true}))
  },t)
  await draw()
}
async function upload(data){
  await p.click('#settings')
  await p.waitForSelector('#panel #identity1:not(:empty)')
  await p.setInputFiles('#file',{name:'battle.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))})
  await p.waitForFunction(()=>document.querySelector('#panel .primary')?.textContent==='复算战报')
  await p.click('#panel .primary')
  await p.locator('#panel').waitFor({state:'hidden'})
}
const speed=rate=>p.locator('#rates').getByRole('button',{name:rate+'×',exact:true}).click()
async function single(){
  const b=startBattle(17),expected={},old=init(17)
  const marks=[[220,43,'rider'],[237,0,'press'],[269,39,'charge'],[373,5,'shield'],[375,21,'short'],[595,14,'long']]
  const watch=[0,1,475,...marks.map(a=>a[0])]
  while(!b.result){
    if(watch.includes(b.tick))expected[b.tick]=hash(report(b))
    step(b)
  }
  expected[b.tick]=hash(report(b))
  const match=async t=>{
    const data=await p.evaluate(()=>game.report())
    assert.equal(data.tick,t)
    assert.equal(hash(data),expected[t],'browser state '+t)
    checks.push({tick:t,digest:expected[t]})
  }
  await match(0)
  assert.match(await p.textContent('#phase'),/战斗 V2/)
  await speed(4)
  await p.click('#play')
  await p.waitForFunction(()=>game.battle.tick>=213)
  await photo('live')
  await p.waitForFunction(()=>game.battle.result!==undefined&&!!game.battle.result,null,{timeout:180000})
  await match(b.tick)
  await p.waitForSelector('#stay')
  await photo('end')
  await p.click('#stay')
  await p.click('#inspect')
  const file=await download(p.locator('#save'))
  assert.deepEqual(file,archive(b))
  for(const [t,id,tag] of marks){
    await scrub('#scrub',t)
    await match(t)
    // This is the same focus() handler used on picking an actor.
    await p.evaluate(id=>game.view.focus(game.battle.units[id], game.battle.units),id)
    await photo(tag)
    if(tag==='charge'){
      await p.click('#back')
      await p.click('#next')
      await match(t)
      await speed(.25)
      await p.click('#play')
      await p.waitForFunction(t=>game.battle.tick>=t+5,t)
      await p.click('#play')
      await photo('slow')
    }
  }
  await scrub('#scrub',475)
  await match(475)
  assert.deepEqual(await download(p.locator('#save')),file)
  const partial=archive(restore(file).tape.seek(475))
  await upload(partial)
  await p.click('#latest')
  await match(475)
  await p.click('#next')
  const resume=restore(partial).b
  step(resume)
  assert.equal(hash(await p.evaluate(()=>game.report())),hash(report(resume)))
  while(old.tick<475)step(old)
  const legacy=archive(old)
  await upload(legacy)
  await p.click('#latest')
  assert.equal(hash(await p.evaluate(()=>game.report())),hash(report(old)))
  assert.match(await p.textContent('#phase'),/战斗 V1/)
  assert.deepEqual(await download(p.locator('#save')),legacy)
  await photo('legacy')
  await p.click('#reset')
  await match(0)
}
async function duo(){
  await p.waitForFunction(()=>window.duo?.ready&&duo.final().length===2,null,{timeout:120000})
  const end=await p.evaluate(()=>duo.final())
  assert(end.every(q=>q.combatVersion===2))
  const files=[]
  for(let i=0;i<2;i++){
    const f=await download(p.locator('button.save').nth(i))
    assert.equal(f.version,11)
    const r=restore(f)
    assert.equal(hash(report(r.b)),hash(end[i]))
    files.push(r.tape)
  }
  for(const t of [475,715,269]){
    await scrub('#seek',t)
    const rows=await p.evaluate(()=>duo.reports())
    rows.forEach((r,i)=>assert.equal(hash(r),hash(report(files[i].seek(t)))))
    checks.push({t,frames:rows.map(hash)})
  }
  await p.selectOption('#speed','.25')
  await p.click('#play')
  await p.waitForFunction(()=>duo.tick>273)
  await p.click('#play')
  await photo('split')
  await p.click('#edit')
  await p.waitForSelector('#setup[open]')
  assert.match(await p.textContent('#setup .local'),/2 MiB/)
  const expanded={name:'扩容双窗',planner:{capacity:'expanded',tables:[['图',32768]]},rules:[{group:'*',mode:'attack'}]}
  const bytes=Buffer.from(JSON.stringify(expanded))
  const uploadPlan=size=>p.setInputFiles('#planFile0',{name:'expanded.json',mimeType:'application/json',
    buffer:Buffer.concat([bytes,Buffer.alloc(size-bytes.length,32)])})
  await uploadPlan(2097152)
  await p.waitForFunction(()=>document.querySelector('[data-side="0"] .cost').textContent.includes('2097152'))
  assert.equal(await p.isDisabled('#setup [type=submit]'),false)
  await uploadPlan(2097153)
  await p.waitForFunction(()=>document.querySelector('#setup #status').textContent.includes('2 MiB'))
  assert.equal(await p.isDisabled('#setup [type=submit]'),true)
  checks.push({accepted:2097152,rejected:2097153})
  await photo('expanded-compare')
}
async function cup(){
  await p.click('#arena')
  const input=read('cup-v2.json')
  const count=await p.locator('#entrants input').count()
  for(let i=0;i<count;i++)await p.locator('#entrants input').nth(i).setChecked(i<2)
  const fields=await p.locator('#fields input').count()
  for(let i=0;i<fields;i++)await p.locator('#fields input').nth(i).setChecked(i===0)
  await p.uncheck('#slopeCup')
  await p.fill('#seeds','17')
  await p.click('#startCup')
  await p.waitForFunction(()=>document.querySelector('#notice').textContent.includes('全部换边'),null,{timeout:120000})
  const data=await download(p.locator('#saveCup'))
  if(rollback){
    input.format='gale-cup/4'
    input.rules='gale-m4/3'
  }
  assert.equal(data.spec.rules,rollback?input.rules:currentCup.rules)
  const expected=await tournament(input)
  assert.deepEqual(data,expected)
  const digest=save('cup.json',Buffer.from(JSON.stringify(data)))
  checks.push({format:data.spec.format,digest,expected:hash(expected)})
  await photo('competition')
}
async function fallback(){
  const original=init(17)
  const compare=async (b,version)=>{
    assert((await p.textContent('#phase')).includes('战斗 V'+version))
    const digest=hash(report(b))
    assert.equal(hash(await p.evaluate(()=>game.report())),digest)
    checks.push({tick:b.tick,version,digest})
  }
  await compare(original,1)
  assert.deepEqual(archive(restore(rollback.rerun).b),rollback.rerun)
  const current=startBattle(17)
  while(current.tick<475)step(current)
  await upload(archive(current))
  await p.click('#latest')
  await compare(current,2)
  await p.click('#next')
  step(current)
  await compare(current,2)
  await photo('continued')
  await p.click('#reset')
  await compare(original,1)
  await photo('reverted')
  await cup()
}
try{
  for(const route of ['combat-lab/trial/rules.js','combat-acceptance/watch.mjs','combat-v2/../package.json','combat-v2/settings.mjs'])
    assert.equal((await fetch(base+route)).status,404)
  browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--use-angle=d3d11']})
  p=await browser.newPage({viewport:{width:1440,height:940},acceptDownloads:true})
  p.setDefaultTimeout(30000)
  p.on('pageerror',e=>{console.log(e.stack);errors.push(e.message)})
  p.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
  p.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
  await p.goto(base+(mode==='duo'?'wheel.html':''))
  if(mode!=='duo')await p.waitForFunction(()=>!!window.game)
  await ({main:single,duo,cup,fallback})[mode]()
  await draw()
  const gpu=await p.evaluate(()=>{const gl=document.querySelector('canvas').getContext('webgl2')
    return gl?.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)})
  console.log(save('results.json',{checks,shots,errors,browser:browser.version(),gpu}),checks.length)
}catch(e){
  if(p){console.log(errors);save('failure.png',await p.screenshot())}
  throw e
}finally{
  await browser?.close()
  server.close()
}
