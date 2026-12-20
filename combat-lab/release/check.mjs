// Read-only integrity check on the delivered package and original evidence.
import {readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const local=f=>join(import.meta.dirname,f)
const index=JSON.parse(readFileSync(local('evidence.json')))
const dir=resolve(index.root)
const {meta,sha}=await import(pathToFileURL(join(dir,'combat-lab/trial/identity.mjs')))
assert.equal(meta.build,index.build)
const read=file=>{
  const buf=readFileSync(join('.experiments',file.path))
  assert.equal(sha(buf),file.sha,file.path)
  return JSON.parse(buf)
}
const stats=read(index.summary)
assert.deepEqual(stats.files,index.files)
for(const [file,digest] of Object.entries(stats.runner))
  assert.equal(sha(readFileSync(local(file))),digest,file)
for(const [file,digest] of Object.entries(meta.files))if(file.startsWith('combat-lab/release/'))
  assert.equal(sha(readFileSync(file)),digest,file)
for(const [key,f] of Object.entries(index.files)){
  const d=read(f)
  assert.equal(d.build,index.build,key)
  if(key==='browser'){
    for(const [name,h] of Object.entries(d.shots))assert.equal(sha(readFileSync(join('.experiments',f.path,'..',name+'.png'))),h)
  }
}
for(const f of Object.values(index.calibration)){
  const buf=readFileSync(join('.experiments',f.path))
  assert.equal(sha(buf),f.sha)
  assert.equal(JSON.parse(buf).build,f.build)
}
console.log(meta.format,index.build,Object.keys(index.files).length,stats.totals)
