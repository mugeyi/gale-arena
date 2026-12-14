// Fixed-camera diagnostic only. Gameplay performance is measured by poses-bench.
import { chromium } from 'playwright'
import { serve } from './server.js'
import { readFileSync, writeFileSync } from 'node:fs'
const server = serve(0)
const browser = await chromium.launch({
  channel: 'msedge',
  headless: false,
  args: ['--enable-gpu', '--use-angle=d3d11'],
})
const prior = process.argv.includes('--prior')
try {
  const p = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  p.on('pageerror', (e) => console.error(e.message))
  if (prior)
    for (const name of ['art', 'world', 'rig', 'vesture', 'stride', 'motion', 'motion-data', 'director'])
      await p.route('**/' + name + '.js', (r) =>
        r.fulfill({ path: 'baseline-v20/' + name + '.js', contentType: 'text/javascript' }),
      )
  await p.route('**/main.js', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body: `
 import {world} from './world.js'
 import {restore} from './replay.js'
 import {seekView} from './view-motion.js'
 const v=world()
 const render=v.renderer.render.bind(v.renderer)
 let scene
 v.renderer.render=(s,c)=>{scene=s;render(s,c)}
 v.quality(true)
 window.run=async file=>{
  const b=seekView(restore(file).tape,444)
  v.focus(b.units[5],b.units)
  const gl=v.renderer.getContext(), px=new Uint8Array(4)
  const draw=()=>{v.draw(b,444);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px)}
  for(let j=0;j<24;j++)draw()
  const geometry={}
  for(const m of scene.children){
    if(!m.visible||!m.geometry) continue
    const n=(m.geometry.index?.count??m.geometry.attributes.position.count)/3
    const key=m.name||(m.isSkinnedMesh?'skin':m.type+'-'+Math.round(n))
    const row=geometry[key]??(geometry[key]={count:0,tri:0,shadows:0})
    const count=m.count??1
    row.count+=count;row.tri+=Math.round(n*count)
    if(m.castShadow)row.shadows+=Math.round(n*count)
  }
  const conditions={}
  for(const k of ['complete','frozenShadows','noSkin','noCharacters','check']){
    const samples=[]
    v.renderer.shadowMap.autoUpdate=k!=='frozenShadows'
    for(let i=0;i<70;i++){
      await new Promise(requestAnimationFrame)
      v.renderer.render=(s,c)=>{
        const hidden=[]
        if(k==='noSkin'||k==='noCharacters')for(const m of s.children){
         if(m.visible&&(m.isSkinnedMesh||(k==='noCharacters'&&m.instanceMatrix&&m.instanceColor&&m.material.isMeshStandardMaterial))){m.visible=false;hidden.push(m)}
        }
        render(s,c)
        for(const m of hidden)m.visible=true
      }
      const start=performance.now()
      draw()
      if(i>9)samples.push(performance.now()-start)
    }
    samples.sort((a,b)=>a-b)
    conditions[k]={ms:samples[30],p95:samples[57],tri:v.renderer.info.render.triangles,calls:v.renderer.info.render.calls,focused:document.hasFocus()}
  }
  return {geometry,conditions,edge:navigator.userAgent}
 }
 `,
    }),
  )
  await p.goto('http://127.0.0.1:' + server.address().port)
  await p.waitForFunction(() => !!window.run)
  const out = await p.evaluate((f) => run(f), JSON.parse(readFileSync('trend-901.json')))
  console.log(out.conditions)
  console.log(
    Object.entries(out.geometry)
      .sort((a, b) => b[1].tri - a[1].tri)
      .slice(0, 9),
  )
  const suffix = process.argv.includes('--initial') ? '-initial' : ''
  writeFileSync(
    'poses-' + (prior ? 'v20' : 'v21') + '/profile' + suffix + '.json',
    JSON.stringify(out, null, 2),
  )
} finally {
  await browser.close()
  server.close()
}
