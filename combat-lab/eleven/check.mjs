// Read-only. No simulation or regeneration of the evidence.
import {readFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const local=f=>join(import.meta.dirname,f)
const index=JSON.parse(readFileSync(local('evidence.json')))
const prior=JSON.parse(readFileSync(local('../release/evidence.json')))
const identity=async dir=>import(pathToFileURL(resolve(dir,'combat-lab/trial/identity.mjs')))
const {meta,sha,hash,read}=await identity(index.root)
const {meta:k}=await identity(prior.root)
assert.equal(k.build,prior.build)
assert.equal(meta.parent,k.build)
assert.equal(meta.build,index.build)
assert.equal(meta.format,'field-trial/11')
const get=file=>{
  const bytes=readFileSync(join('.experiments',file.path))
  assert.equal(sha(bytes),file.sha,file.path)
  return JSON.parse(bytes)
}
const summary=get(index.summary)
assert.deepEqual(summary.files,index.files)
for(const f of ['head','root','node','engine','motion','trajectory','build','prior','lock','app','comparison','controlApp'])assert.equal(summary[f],index[f],f)
for(const [path,h] of Object.entries(summary.runner))assert.equal(sha(readFileSync(local(path))),h,path)
for(const [path,h] of Object.entries(meta.files))if(path.startsWith('combat-lab/eleven/'))assert.equal(sha(readFileSync(path)),h,path)
const common=Object.entries(k.files).filter(([f,h])=>meta.files[f]===h)
assert.equal(common.length,171)
assert.equal(hash(common),index.lock)
for(const name of ['motion','trajectory'])assert.equal(meta[name],k[name])
assert.equal(meta.base.build,k.base.build)
assert.equal(sha(read('combat-lab/fit/eleven.js').toString().replace("import {edgeTest} from '../eleven/material.js'","import {edgeTest} from '../trial/sweep.js'")),k.files['combat-lab/fit/actions.js'])
for(const [key,f] of Object.entries(index.files)){
  const row=get(f)
  for(const field of ['build','node','prior','lock','engine'])assert.equal(row[field],index[field],key+' '+field)
  // The lifecycle record uses "motion" for its pose samples. Its build is
  // bound to the same r3 assets through the validated package manifest.
  if(key==='cases'){
    assert.equal(row.motion.length,18)
    assert.equal(new Set(row.motion.map(m=>m.slot+'-'+m.flip)).size,18)
    assert.equal(meta.motion,index.motion)
  }else assert.equal(row.motion,index.motion)
  if(row.identity)assert.equal(row.identity,index.comparison)
  if(key==='browser'||key==='control'){
    assert.equal(row.app,key==='browser'?index.app:index.controlApp)
    assert.equal(row.errors.length,0)
    for(const [name,h] of Object.entries(row.shots))assert.equal(sha(readFileSync(join('.experiments',f.path,'..',name+'.png'))),h)
  }
}
for(const f of Object.values(index.calibration))assert.equal(get(f).build,f.build)
assert.equal(get(index.files.receiver).sha,index.calibration.repro11.sha)
assert.equal(get(index.files.measured).source,index.files.cost.sha)
const {install}=await import('./overlap.js')
const {variants,labels}=await import(pathToFileURL(resolve(index.root,'combat-lab/trial/rules.js')))
assert.equal(hash([meta.build,summary.runner['overlap.js'],install(variants,labels)]),index.comparison)
console.log(meta.format,meta.build,'locked',common.length,'records',Object.keys(index.files).length,'pilots',Object.keys(index.calibration).length,summary.counts)
