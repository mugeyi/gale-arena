// Preserve the browser files used in one measured build. No script outside
// the lab's server allowlist, private input, Git metadata or .env is copied.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {dirname,join} from 'node:path'
import {snapshot,serve} from './serve.mjs'
import assert from 'node:assert/strict'

const [action,build,port]=process.argv.slice(2)
if(!['save','view'].includes(action)||!/^[0-9a-f]{64}$/.test(build))throw Error('需要 save 或 view 和完整实验场版本指纹')
const folder=fileURLToPath(new URL('../.work/combat-lab-'+build+'/',import.meta.url))
const sha=data=>createHash('sha256').update(data).digest('hex')
if(action==='save'){
  const {manifest,store}=snapshot()
  assert.equal(manifest.build,build,'当前依赖与要保存的版本不同')
  mkdirSync(dirname(folder),{recursive:true})
  mkdirSync(folder)
  for(const [name,data] of store){
    const to=join(folder,name.slice(1))
    mkdirSync(dirname(to),{recursive:true})
    writeFileSync(to,data,{flag:'wx'})
    assert(readFileSync(to).equals(data))
  }
  console.log(folder,store.size)
}else{
  const bytes=readFileSync(join(folder,'manifest.json'))
  const manifest=JSON.parse(bytes)
  assert.equal(manifest.build,build)
  assert.equal(sha(JSON.stringify(manifest.files)),build)
  const store=new Map([['/manifest.json',bytes]])
  for(const [f,digest] of Object.entries(manifest.files)){
    assert(/^(?:[\w-]+\/)*[\w.-]+\.(?:js|html|css|glb)$/.test(f))
    const data=readFileSync(join(folder,f))
    assert.equal(sha(data),digest,f)
    store.set('/'+f,data)
  }
  const server=serve(Number(port??5189),{manifest,store})
  server.on('listening',()=>console.log('http://127.0.0.1:'+server.address().port+'/  '+build))
}
