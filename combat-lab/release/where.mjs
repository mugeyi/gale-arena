import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {cpus,release} from 'node:os'
import assert from 'node:assert/strict'
export const r3=resolve('.work/motion-joint-6f1bf2a-r3/lab')
export const root=resolve(process.argv[2]||r3)
export const load=f=>import(pathToFileURL(join(root,f)))
export const {meta,read,sha,hash}=await load('combat-lab/trial/identity.mjs')
export const evidence=JSON.parse(readFileSync('combat-lab/joint/evidence.json'))
export const motion=JSON.parse(readFileSync(join(r3,'../source.json')))
assert.equal(motion.build,'ca1655afdbadc5a65ed486f8bc037f7ad7930c474c06e40c1391fa385760c913')
assert.equal(motion.previous,evidence.build)
assert.equal(meta.base.engine,evidence.engine)
assert.equal(meta.trajectory,evidence.trajectory)
assert.equal(meta.format==='field-trial/10'?meta.motion:meta.build,motion.build)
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
  const dir=resolve('.experiments','release-'+label+'-'+Date.now())
  mkdirSync(dir)
  console.log(dir)
  const env={build:meta.build,engine:meta.base.engine,motion:motion.build,node:process.version,cpu:cpus()[0].model,os:release(),runner}
  return (file,body)=>writeFileSync(join(dir,file),Buffer.isBuffer(body)?body:JSON.stringify({...env,...body}),{flag:'wx'})
}
