import {readFileSync,writeFileSync,readdirSync,mkdirSync} from 'node:fs'
import {join,dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'

const root=fileURLToPath(new URL('../../',import.meta.url))
const sha=b=>createHash('sha256').update(b).digest('hex')
const hash=o=>sha(JSON.stringify(o))
const old=resolve(process.argv[2]??join(root,'.work','combat-infantry-1797670574428'))
const checks=resolve(process.argv[3]??join(root,'.experiments','infantry-check-1797670613351'))
const lab=JSON.parse(readFileSync(join(old,'lab.json')))
assert.equal(lab.build,'8ccc041788d22ce22a4f3050df8e4ac2691571cf6030823a8e450f17d908dc97')
assert.equal(hash(lab.files),lab.build)
assert.equal(hash(lab.base.files),'8ab7bfdaa03f12aa63ff6de102605d2aafeed6a60548222f519cb33e16d55ecb')
assert.equal(hash(lab.base.engineFiles),lab.base.engine)
const table=JSON.parse(readFileSync(join(checks,'tracks.json')))
assert.equal(hash(table),'4870a4b942f487501633c4b9b6ba20a73d607f84cef8546cf87c376ed70b70fc')
assert.equal(table.n,64)
const results=JSON.parse(readFileSync(join(checks,'results.json')))
assert.equal(results.meta.build,lab.build)
const output=join(root,'.work','combat-trial-'+Date.now())
mkdirSync(output)
const files={}
function put(name,bytes){
  assert(/^(?:[\w-]+\/)*[\w.-]+\.(?:js|mjs|md|html|css|json|glb)$/.test(name),name)
  const p=join(output,name)
  mkdirSync(dirname(p),{recursive:true})
  writeFileSync(p,bytes,{flag:'wx'})
  files[name]=sha(bytes)
  assert.equal(sha(readFileSync(p)),files[name])
}
function splice(text,token,next){
  assert.equal(text.split(token).length,2,token)
  return text.replace(token,()=>next)
}
// These seams apply to new bytes in the private package only. The unchanged
// engine sits beside this copy for a per-step parity control.
function variant(text){
  let src="import * as trial from './combat-lab/trial/rules.js'\n"+text
  for(const [a,b] of [
    ['    u.pre = u.wind','    u.pre = u.wind\n    if (b.trial) trial.begin(b, u, target, live)'],
    ['if (v.hp) face = towards(u, v)','if (b.trial && u.stroke?.axis != null) face = u.stroke.axis\n      else if (v.hp) face = towards(u, v)'],
    ['  b.tick++\n','  b.tick++\n  if (b.trial) b.notes = []\n'],
    ['  for (let u of live) {\n    if (!u.wind || --u.wind) continue',[
      '  const verdicts = b.trial ? trial.resolve(b, live, shield) : null',
      '  for (let u of live) {',
      '    if (verdicts?.has(u.id)) {',
      '      const result = verdicts.get(u.id)',
      '      if (result) {',
      '        const {v, factor} = result',
      '        const [kind, raw] = melee(u, v, distance(u, v), b.tight)',
      '        hits.push([u, v, u.x, u.z, kind, Math.round(raw * factor)])',
      '      }',
      '      continue',
      '    }',
      '    if (!u.wind || --u.wind) continue'
    ].join('\n')],
    ['if (shield(v, x, z)) {','if ((!arrow ? verdicts?.get(u.id)?.block : undefined) ?? shield(v, x, z)) {'],
    ['  if (fallen.length || b.tick >= limit) {','  if (b.trial) trial.after(b, live, verdicts)\n  if (fallen.length || b.tick >= limit) {']
  ])src=splice(src,a,b)
  return src
}
for(const [f,expected] of Object.entries(lab.files)){
  let bytes=readFileSync(join(old,f))
  assert.equal(sha(bytes),expected,f)
  if(f==='sim.js'){
    put('original-sim.js',bytes)
    bytes=variant(bytes.toString())
  }
  if(f==='combat-lab/infantry/bake.mjs'){
    let probe=bytes.toString().split('export function calibrators()')[0]
    probe=splice(probe,'read,meta,hash,save,outputDirectory','read')
    probe=splice(probe,"'./fixtures.js'","'../infantry/fixtures.js'")
    put('combat-lab/trial/rig.mjs',probe)
  }
  if(f==='replay.js')bytes=splice(bytes.toString(),'export function archive(b) {',
    "export function archive(b) {\n  if (b.trial) throw Error('private trial only')")
  if(f==='combat-clips.js'){
    bytes="import {progress} from './combat-lab/trial/phase.js'\n"+bytes.toString()
    for(const pick of ['pick(1, 6, 43)','pick(7, 3, 48)'])
      bytes=splice(bytes,pick,'(u.stroke?.end === endTick ? u.stroke.clip : '+pick+')')
    bytes=splice(bytes,'hit * (1 + age / Math.max(1, pre))','hit * progress(u.stroke, endTick, age, pre)')
  }
  put(f,bytes)
}
for(const f of readdirSync(new URL('.',import.meta.url)).sort()){
  if(/^[\w-]+\.(?:m?js|css|html)$/.test(f))put('combat-lab/trial/'+f,readFileSync(new URL(f,import.meta.url)))
}
// 7 keys on [W-3,W], plus W+1 for the defensive recovery only.
const clips={}
for(let k=1;k<=9;k++)clips[k]=[0,32,64,96,128,160,192,256].map(i=>table.clips[k].samples[i])
put('combat-lab/trial/keys.js','export const keys='+JSON.stringify({clips,idle:table.idle})+'\n')
put('reference.json',JSON.stringify(results.cases))
put('full-tracks.json',JSON.stringify(table))
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim()
const meta={format:'infantry-trial/4',base:lab.base,previous:lab.build,trajectory:hash(table),
  files,build:hash(files),node:process.version,head:git('rev-parse','HEAD'),status:git('status','--branch','--short')}
writeFileSync(join(output,'trial.json'),JSON.stringify(meta,null,2),{flag:'wx'})
console.log(output)
