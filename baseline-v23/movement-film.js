import { chromium } from 'playwright'
import { serve } from './server.js'
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const old = process.argv.includes('--before'),
  tag = old ? 'v19' : 'v20'
const server = serve(0),
  browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
try {
  const p = await browser.newPage({ viewport: { width: 800, height: 600 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  if (old)
    for (const f of ['art', 'world', 'rig', 'stride'])
      await p.route('**/' + f + '.js', (r) =>
        r.fulfill({ path: 'baseline-v19/' + f + '.js', contentType: 'text/javascript' }),
      )
  else
    for (const f of ['art', 'motion', 'motion-data', 'vesture', 'world', 'rig', 'stride', 'director'])
      await p.route('**/' + f + '.js', (r) =>
        r.fulfill({ path: 'baseline-v20/' + f + '.js', contentType: 'text/javascript' }),
      )
  await p.route('**/main.js', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body: `
 import {world} from './world.js'
 import {init,step,ground,report} from './sim.js'
 import {restore} from './replay.js'
 const v=world();v.quality(true)
 let b,at,id,k
 window.start=(role)=>{
 k=role;id=0
 if(k<6){
 const attack={name:'演示',rules:[{group:'*',mode:'attack'}]}
 b=init(53,attack,attack,Array.from({length:5},(_,i)=>+(i===k)),[1,0,0,0,0])
 const set=()=>{
 b.units[0].x=-[7,9,25,25,24,16][k];b.units[0].z=0
 b.units.find(u=>u.team).x=0
 }
 set()
 const initial=structuredClone(b)
 while(!b.result&&!b.events.some(e=>e[2]===0))step(b)
 at=b.events.find(e=>e[2]===0)?.[0]
 if(!at)throw Error('missing event '+k)
 b=initial
 }else{
 at=[225,327,435,254][k-6];id=[36,70,5,36][k-6]
 b=window.match.seek(at-24)
 }
 v.focus(b.units[id],b.units)
 return at
 }
 window.drawFrame=frame=>{
 const t=at+(frame<60?-24+frame*20/30:-10+(frame-60)*5/30)
 if(frame===60)window.start(k)
 while(b.tick<Math.ceil(t)&&!b.result)step(b)
 const u=b.units[id],m=u.k>=3
 const x=u.x+(1-(t-b.tick+1))*((u.px??u.x)-u.x),z=u.z+(b.tick-t)*((u.pz??u.z)-u.z)
 const d=m?6.15:4.55
 v.controls.target.set(x,ground(x,z)+(m?1.5:1.1),z)
 v.camera.position.copy(v.controls.target)
 v.camera.position.x+=k<6?.88:2.1
 v.camera.position.y+=k<6?.44:2.95
 v.camera.position.z+=k<6?d:-d
 v.controls.update()
 v.draw(b,t)
 return v.renderer.domElement.toDataURL('image/jpeg',.92).split(',')[1]
 }
 window.loadMatch=file=>{window.match=restore(file).tape}
 window.snapshot=()=>report(b)
 `,
    }),
  )
  await p.goto('http://127.0.0.1:' + server.address().port)
  await p.waitForFunction(() => window.loadMatch !== undefined)
  await p.evaluate((data) => window.loadMatch(data), JSON.parse(readFileSync('trend-901.json')))
  const ff = spawn(
    'ffmpeg',
    [
      '-v',
      'error',
      '-y',
      '-f',
      'image2pipe',
      '-framerate',
      '30',
      '-vcodec',
      'mjpeg',
      '-i',
      '-',
      '-pix_fmt',
      'yuv420p',
      '-c:v',
      'libx264',
      '-crf',
      '17',
      '-preset',
      'veryfast',
      'movement-' + tag + '.mp4',
    ],
    { windowsHide: true, stdio: ['pipe', 'ignore', 'inherit'] },
  )
  const result = []
  for (let k = 0; k < 10; k++) {
    const tick = await p.evaluate((k) => window.start(k), k)
    const shots = []
    for (let frame = 0; frame < 180; frame++) {
      const buf = Buffer.from(await p.evaluate((i) => window.drawFrame(i), frame), 'base64')
      if (!ff.stdin.write(buf)) await once(ff.stdin, 'drain')
      if ([36, 59, 120, 179].includes(frame)) {
        const state = await p.evaluate(() => window.snapshot())
        shots.push(createHash('sha256').update(JSON.stringify(state)).digest('hex'))
        if (frame === 120) writeFileSync('pose-' + tag + '-' + k + '.jpg', buf)
      }
    }
    result.push({ k, tick, shots })
    console.log(tag, k, tick)
  }
  ff.stdin.end()
  assert.equal((await once(ff, 'exit'))[0], 0)
  assert.deepEqual(errors, [])
  writeFileSync('movement-' + tag + '.json', JSON.stringify(result, null, 2))
  if (!old) assert.deepEqual(result, JSON.parse(readFileSync('movement-v19.json')))
} finally {
  await browser.close()
  server.close()
}
