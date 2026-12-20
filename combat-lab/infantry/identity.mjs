import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
export const sha=x=>createHash('sha256').update(x).digest('hex')
export const hash=x=>sha(JSON.stringify(x))
export const root=fileURLToPath(new URL('../../',import.meta.url))
export const read=f=>readFileSync(join(root,f))
export const meta=JSON.parse(read('lab.json'))
export function check(){
  assert.equal(hash(meta.files),meta.build)
  for(const [f,h] of Object.entries(meta.files))assert.equal(sha(read(f)),h,f)
  assert.equal(process.version,meta.node)
  for(const [f,h] of Object.entries(meta.base.engineFiles))if(meta.files[f])assert.equal(meta.files[f],h,f)
}
check()
export const outputDirectory=label=>{
  const dir=resolve('.experiments','infantry-'+label+'-'+Date.now())
  mkdirSync(dir)
  console.log(dir)
  return dir
}
export const save=(dir,f,o)=>writeFileSync(join(dir,f),JSON.stringify(o,null,2),{flag:'wx'})
