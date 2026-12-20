import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
export const sha=x=>createHash('sha256').update(x).digest('hex')
export const hash=x=>sha(JSON.stringify(x))
const root=fileURLToPath(new URL('../../',import.meta.url))
export const read=f=>readFileSync(join(root,f))
export const meta=JSON.parse(read('trial.json'))
assert.equal(meta.format,'infantry-trial/4')
assert.equal(hash(meta.files),meta.build)
assert.equal(process.version,meta.node)
for(const [f,h] of Object.entries(meta.files))assert.equal(sha(read(f)),h,f)
assert.equal(meta.files['original-sim.js'],meta.base.files['sim.js'])
export const out=label=>{
  const dir=resolve('.experiments','trial-'+label+'-'+Date.now())
  mkdirSync(dir)
  console.log(dir)
  return (name,body)=>writeFileSync(join(dir,name),Buffer.isBuffer(body)?body:JSON.stringify(body),{flag:'wx'})
}
