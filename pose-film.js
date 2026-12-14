import { chromium } from 'playwright'
import { serve } from './server.js'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { clips } from './pose-scenes.js'
const old = process.argv.includes('--before'),
  quick = process.argv.includes('--proof')
const tag = old ? 'v20' : 'v21',
  dir = 'poses-' + tag
const server = serve(0)
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
const fps = 60,
  duration = 6
const selection = process.argv
  .find((s) => s.startsWith('--only='))
  ?.slice(7)
  .split(',')
mkdirSync(dir, { recursive: true })
try {
  const p = await browser.newPage({ viewport: { width: 960, height: 720 } })
  const errors = []
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text())
      console.log(m.text())
    }
  })
  if (old)
    for (const f of ['art', 'motion', 'motion-data', 'vesture', 'world', 'rig', 'stride', 'director'])
      await p.route('**/' + f + '.js', (r) =>
        r.fulfill({ path: 'baseline-v20/' + f + '.js', contentType: 'text/javascript' }),
      )
  await p.route('**/main.js', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body: `
 import {world} from './world.js'
 import {ground,report} from './sim.js'
 import {restore} from './replay.js'
 import {advance,duel} from './pose-scenes.js'
 const v=world();v.quality(true)
 let b,c,id,tape
 window.loadMatch=file=>{tape=restore(file).tape}
 window.start=(clip)=>{
   c=clip;id=c.id??0
   b=c.id===undefined?duel(c):tape.seek(c.tick-44)
   v.controls.dispatchEvent({type:'start'})
 }
 window.drawFrame=(offset)=>{
   const t=c.tick+offset
   if(Math.ceil(t)<b.tick)window.start(c)
   advance(b,t)
   const u=b.units[id]
   const x=u.x+(b.tick-t)*((u.px??u.x)-u.x),z=u.z+(b.tick-t)*((u.pz??u.z)-u.z)
   const foot=u.k===1,m=u.k>=3,group=c.id!==undefined
   let distance=m?6.37:foot?5.25:3.98, side=1,front=.07, lift=.38
   if(c.name==='foot'){front=-.09;lift=.61}
   if(c.name==='horse'){front=-.12;lift=.81}
   if(c.name==='advance'){front=.26;lift=.92}
   if(c.name==='open'){front=.18;lift=.64}
   if(c.name==='charge'){front=-.18;lift=1.43}
   if(c.name==='second'){front=-.38;lift=1.25}
   if(c.name==='third'){front=-.55;lift=1.54}
   if(c.name==='tight'){front=-.32;lift=.89}
   if(c.name==='halt'){front=.22;lift=.9}
   if(group){lift=3.62;distance=5.5;side=-1;front=.48}
   v.controls.target.set(x+(group?0:m?.56:foot?.62:.37),ground(x,z)+(m?1.39:1.1),z)
   v.camera.position.copy(v.controls.target)
   v.camera.position.x+=distance*front
   v.camera.position.y+=lift
   v.camera.position.z+=distance*side
   v.controls.update()
   v.draw(b,t)
   return v.renderer.domElement.toDataURL('image/jpeg',.95).split(',')[1]
 }
 window.snapshot=()=>report(b)
 `,
    }),
  )
  await p.goto('http://127.0.0.1:' + server.address().port)
  await p.waitForFunction(() => window.loadMatch !== undefined)
  await p.evaluate((data) => window.loadMatch(data), JSON.parse(readFileSync('trend-901.json')))
  const result = []
  for (const c of clips) {
    if (selection && !selection.includes(c.name)) continue
    await p.evaluate((c) => window.start(c), c)
    const marks = quick
      ? [-14, -8, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 5, 8, 11, 14]
      : Array.from({ length: fps * duration }, (_, f) =>
          f < fps * 2 ? -24 + (f * 20) / fps : -10 + ((f - fps * 2) * 5) / fps,
        )
    const ff = quick
      ? null
      : spawn(
          'ffmpeg',
          [
            '-v',
            'error',
            '-y',
            '-f',
            'image2pipe',
            '-framerate',
            String(fps),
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
            '-threads',
            '5',
            dir + '/' + c.name + '.mp4',
          ],
          { windowsHide: true, stdio: ['pipe', 'ignore', 'inherit'] },
        )
    const shots = []
    try {
      for (const [i, dt] of marks.entries()) {
        const buf = Buffer.from(await p.evaluate((n) => window.drawFrame(n), dt), 'base64')
        if (ff && !ff.stdin.write(buf)) await once(ff.stdin, 'drain')
        if (quick) writeFileSync(dir + '/' + c.name + '-' + i + '.jpg', buf)
        if (!quick && [0, 54, 72, 119, 120, 210, 240, 270, 359].includes(i)) {
          const state = await p.evaluate(() => window.snapshot())
          shots.push(createHash('sha256').update(JSON.stringify(state)).digest('hex'))
          if (i === 240) writeFileSync(dir + '/' + c.name + '.jpg', buf)
        }
      }
    } finally {
      if (ff) {
        ff.stdin.end()
        assert.equal((await once(ff, 'exit'))[0], 0)
      }
    }
    assert.deepEqual(errors, [])
    result.push({ name: c.name, tick: c.tick, shots })
    console.log(tag, c.name, c.tick)
  }
  if (!quick && !selection) {
    writeFileSync(dir + '/checkpoints.json', JSON.stringify(result, null, 2))
    if (!old) assert.deepEqual(result, JSON.parse(readFileSync('poses-v20/checkpoints.json')))
  }
} finally {
  await browser.close()
  server.close()
}
