import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import {snapshot} from '../serve.mjs'
import {meta,read,sha,hash} from '../../.work/combat-balance-1797678582310/combat-lab/trial/identity.mjs'
const {manifest:base,store}=snapshot()
assert.equal(meta.build,'6240b54128a1766132564a8dbad088d6e18357bc7e115c6d2020178c42d3f664')
assert.equal(base.engine,meta.base.engine)
const delta=Object.keys(base.files).filter(k=>base.files[k]!==meta.base.files[k])
for(const f of delta)assert(['art.js','company.js','human-motion/arsenal/arsenal.glb'].includes(f),'inspect new visual dependency '+f)
const dir=resolve('.work','combat-final-rig-'+Date.now()),files={}
mkdirSync(dir)
const put=(k,b)=>{
  const p=join(dir,k)
  mkdirSync(join(p,'..'),{recursive:true})
  writeFileSync(p,b,{flag:'wx'})
  files[k]=sha(b)
}
for(const name in meta.files){
  let bytes=delta.includes(name)?store.get('/'+name):read(name)
  assert.equal(sha(bytes),delta.includes(name)?base.files[name]:meta.files[name])
  if(name==='art.js'&&delta.includes(name)){
    const from='dy = ground(a.x, a.z) + 1 - h'
    assert.equal(bytes.toString().split(from).length,2)
    bytes=bytes.toString().replace(from,'dy = (a.flight?.end[1] ?? (ground(a.x, a.z) + 1)) - h')
  }
  if(name==='combat-lab/flight/bake.mjs'){
    bytes=bytes.toString()
      .replace('const b=sample(t),u=b.units[id]', 'const b=clip?structuredClone(sample(t)):sample(t),u=b.units[id]')
      .replace('at(t,id){','at(t,id,clip){')
      .replace('const frame=pool.draw','if(clip&&u.stroke)u.stroke={...u.stroke,clip};const frame=pool.draw')
      .replace('return {t,id,clip:p.layers','const at=(m,...v)=>local(new T.Vector3(...v).applyMatrix4(m)),disk=p.shield?.mat;return {disc:disk&&[at(disk,.06,0,0),at(disk,.06,1,0),at(disk,1.06,0,0)],edge:w?.kind==="直剑"?at(w.mat,.1693,.4513,0):null,base:w?.base&&local(w.base),mid:w&&local(w.mid),t,id,clip:p.layers')
  }
  put(name,bytes)
}
function channels(f){
  const b=readFileSync(f),end=20+b.readUInt32LE(12),g=JSON.parse(b.subarray(20,end)),buf=b.subarray(end+8)
  const slice=i=>{
    const v=g.bufferViews[g.accessors[i].bufferView],off=v.byteOffset??0
    return sha(buf.subarray(off,off+v.byteLength))
  }
  return Object.fromEntries(g.animations.map(a=>[a.name,hash(a.samplers.map(s=>[slice(s.input),slice(s.output)]))]))
}
const live=channels(join(dir,'human-motion/arsenal/arsenal.glb')),candidates={}
for(const label of ['pike','round2']){
  const f='human-motion/'+label+'/',track=channels(f+'candidate.glb')
  candidates[label]={candidate:sha(readFileSync(f+'candidate.glb')),tracks:sha(readFileSync(f+'tracks.json')),
    different:Object.keys(live).filter(k=>live[k]!==track[k])}
}
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
const seal={...meta,previous:meta.build,files,build:hash(files),base,delta,candidates,script:sha(readFileSync(import.meta.filename)),head:git('rev-parse','HEAD'),status:git('status','--short','--branch')}
writeFileSync(join(dir,'trial.json'),JSON.stringify(seal,null,2),{flag:'wx'})
console.log(dir)
console.log(base.build,seal.build,delta,candidates.round2.different)
