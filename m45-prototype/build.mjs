// Build isolated, read-only ESM graphs in ignored scratch space. Root sim stays literal.
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
export const root = fileURLToPath(new URL('../', import.meta.url))
export const dir = root + 'm45-prototype/'
export const read = (p) => fs.readFileSync(p, 'utf8')
export const hash = (x) =>
  createHash('sha256')
    .update(typeof x === 'string' ? x : JSON.stringify(x))
    .digest('hex')
const out = root + '.work/m45/'
const src = {},
  load = (name) => (src[name] ??= read(root + name))
function patch(s, a, b) {
  if (!s.includes(a)) throw Error('missing anchor ' + a)
  return s.replace(a, b)
}
function sim(s, map) {
  s = patch(
    s,
    '  return b\n}',
    `  return b
}
export function openTrial(input,seed,p,q,one,two){
 if(input.map!=='${map}' || typeof input.slopes!=='boolean'|| typeof input.cover!=='boolean')throw Error('terrain mismatch')
 const b=init(seed,p,q,one,two,false,false,true,true,input.slopes)
 Object.defineProperty(b,'terrainExperiment',{value:Object.freeze({...input}),enumerable:true})
 Object.defineProperty(b,'slopes',{writable:false,configurable:false})
 return b
}`,
  )
  s = patch(
    s,
    "  b.events.push([b.tick, 'fire'",
    `  if(b.terrainExperiment.cover){
 const a=b.arrows.at(-1)
 a.cover=solve(a,'${map}',u.shots)
 }
  b.events.push([b.tick, 'fire'`,
  )
  s = patch(
    s,
    '  if (b.classic) return classicStep(b)',
    `  if(b.terrainExperiment?.map!=='${map}'||b.terrainExperiment.slopes!==b.slopes)throw Error('use openTrial')
  if (b.classic) return classicStep(b)`,
  )
  s = patch(
    s,
    '    if (a.end > b.tick) return true',
    `    if(a.cover?.cut?.tick===b.tick){
 b.events.push([b.tick,'terrain',a.id,null,0,{seq:a.cover.seq,...a.cover.cut}])
 return false
 }
    if (a.end > b.tick) return true`,
  )
  return "import {solve} from '../curve.mjs'\n" + s
}
function art(s, map) {
  const start = s.indexOf('      let f = clamp((t - a.start'),
    end = s.indexOf('    stringGeo.setDrawRange', start)
  if (start < 0 || end < start) throw Error('art')
  return (
    `import {reference,track} from '../curve.mjs'
 const height=reference('${map}')
 ` +
    s.slice(0, start) +
    `
 const hit=a.cover?.cut, stop=hit?hit.n/hit.d:1
 const f=Math.min(stop,(t-a.start)/(a.end-a.start))
 const p=track(a,height)(f)
 const tip=hit&&f>=stop?hit:p
 const aim=new V(a.x-a.sx,p.slope,a.z-a.sz).normalize()
 const travel=new M().makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(new V(1,0,0),aim)).setPosition(tip.x,tip.y,tip.z)
 part('looseArrow',nocked,travel,colors[0])
 }
 ` +
    s.slice(end)
  )
}
export function build() {
  const generated = {}
  function write(name, s) {
    fs.writeFileSync(out + name, s)
    generated[name] = hash(s)
  }
  for (const map of ['A', 'C1']) {
    fs.mkdirSync(out + map, { recursive: true })
    const seen = new Set()
    function visit(name) {
      if (seen.has(name)) return
      seen.add(name)
      let s = load(name)
      for (const [, dep] of s.matchAll(/from ['"]\.\/([\w.-]+\.js)['"]/g)) visit(dep)
      if (name === 'terrain.js')
        s =
          `import {surface} from '../../../m45-terrain-study/shape.mjs'
 export const ground=surface('${map}')
 ` + s.slice(s.indexOf('export function uphill'))
      if (name === 'sim.js') s = sim(s, map)
      if (name === 'art.js') s = art(s, map)
      write(map + '/' + name, s)
    }
    for (const entry of ['world.js', 'sim.js']) visit(entry)
  }
  write('curve.mjs', load('m45-prototype/curve.mjs'))
  write('poly.mjs', load('m45-prototype/poly.mjs'))
  write(
    'profile.mjs',
    patch(load('m45-terrain-study/shape.mjs'), "from '../terrain.js'", "from './poly.mjs'"),
  )
  for (const n of [
    'arena.js',
    'replay.js',
    'debrief.js',
    'returns.js',
    'mount-summary.js',
    'package.json',
    'package-lock.json',
  ])
    load(n)
  return { sources: Object.fromEntries(Object.entries(src).map(([k, v]) => [k, hash(v)])), generated }
}
if (import.meta.main) console.log(hash(build()))
