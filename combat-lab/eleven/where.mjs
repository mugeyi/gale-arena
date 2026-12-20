import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {cpus,release} from 'node:os'
import assert from 'node:assert/strict'
const evidenceK=JSON.parse(readFileSync('combat-lab/release/evidence.json'))
export const base=resolve(evidenceK.root)
export const root=resolve(process.argv[2]||base)
export const load=f=>import(pathToFileURL(join(root,f)))
export const {meta,read,sha,hash}=await load('combat-lab/trial/identity.mjs')
export const evidence=evidenceK
export const frozen=JSON.parse(readFileSync(join(base,'trial.json')))
assert.equal(frozen.build,'b49a7a5832023d9e8e8c8d1d2b445502d1f74ec3eada3bc3d3fecd7872003e58')
assert.equal(evidence.build,frozen.build)
assert.equal(meta.format==='field-trial/11'?meta.parent:meta.build,evidence.build)
assert.equal(meta.base.engine,evidence.engine)
assert.equal(meta.trajectory,evidence.trajectory)
assert.equal(meta.motion,evidence.motion)
export const changed=['sim.js','combat-lab/balance/board.js',...['identity.mjs','index.html','cases.js','run.js','rules.js','server.mjs','view.js'].map(n=>'combat-lab/trial/'+n)]
export const locked=Object.keys(frozen.files).filter(p=>!changed.includes(p))
for(const f of locked)assert.equal(meta.files[f],frozen.files[f],f)
if(meta.format==='field-trial/11'){
  const solver=read('combat-lab/fit/eleven.js').toString()
  assert.equal(sha(solver.replace("import {edgeTest} from '../eleven/material.js'","import {edgeTest} from '../trial/sweep.js'")),frozen.files['combat-lab/fit/actions.js'])
}
export function previous(id){
  const file=evidence.files[id],bytes=readFileSync(join('.experiments',file.path))
  assert.equal(sha(bytes),file.sha)
  const data=JSON.parse(bytes)
  assert.equal(data.build,evidence.build)
  return data
}
export const runner=Object.fromEntries(readdirSync(import.meta.dirname).filter(f=>/\.m?js$/.test(f)).sort().map(f=>[f,sha(readFileSync(join(import.meta.dirname,f)))]))
export const {run,setup,record,difference}=await load('combat-lab/trial/run.js')
export const {trials,mirror}=await load('combat-lab/trial/cases.js')
export const {score}=await load('combat-lab/balance/stats.js')
export function out(label){
  const dir=resolve('.experiments','eleven-'+label+'-'+Date.now())
  mkdirSync(dir)
  console.log(dir)
  const env={build:meta.build,engine:meta.base.engine,motion:meta.motion,prior:frozen.build,lock:hash(locked.map(f=>[f,meta.files[f]])),node:process.version,cpu:cpus()[0].model,os:release(),runner}
  return (file,body)=>writeFileSync(join(dir,file),Buffer.isBuffer(body)?body:JSON.stringify({...env,...body}),{flag:'wx'})
}
