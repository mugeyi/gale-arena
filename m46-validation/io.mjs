import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { release } from 'node:os'
import { gzipSync, gunzipSync } from 'node:zlib'
export { fs }
export const dir='m46-validation/'
export const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trimEnd()
export const sha=x=>createHash('sha256').update(x).digest('hex')
export const digest=f=>sha(fs.readFileSync(f))
export const runtime=()=>({node:process.version,v8:process.versions.v8,platform:process.platform,arch:process.arch,os:release()})
export const save=(path,x)=>{
  const zip=path.endsWith('.gz'), s=JSON.stringify(x,null,zip?0:2)+'\n'
  fs.writeFileSync(path,zip?gzipSync(s):s,{flag:'wx'})
}
export const read=path=>JSON.parse(path.endsWith('.gz')?gunzipSync(fs.readFileSync(path)):fs.readFileSync(path))
