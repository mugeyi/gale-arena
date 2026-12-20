import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {install} from './overlap.js'
import {load,root,hash,meta,runner,sha} from './where.mjs'
import {viewer} from './viewer.mjs'
// This optional endpoint has a distinct experiment id. No shared file
// or running instance is mutated by installing the process-local control.
export async function control(){
  const {variants,labels}=await load('combat-lab/trial/rules.js')
  const configuration=install(variants,labels)
  const identity=hash([meta.build,runner['overlap.js'],configuration])
  const {app,serve}=await viewer(root)
  const {store,manifest}=app
  const put=(f,fn)=>{
    const path=(f==='index.html'?'combat-lab/':'combat-lab/trial/')+f
    const s=store.get('/'+path).toString()
    const data=Buffer.from(fn(s))
    assert.notEqual(s,data.toString())
    store.set('/'+path,data)
    manifest.files[path]=sha(data)
  }
  put('rules.js',s=>s+'\n'+readFileSync(join(import.meta.dirname,'overlap.js'),'utf8')+'\ninstall(variants,labels)\n')
  put('view.js',s=>s.replace("['K','L11','J'","['K','overlap11','L11','J'").replace("r='L11'","r='overlap11'")
    .replaceAll(",'K','L11']",",'K','overlap11']").replace("?k:'file11'","?k:'captains'"))
  put('index.html',s=>s.replace('列枪与恢复','重叠恢复对照').replace('L 沿用','重叠恢复原周期沿用 K 的列枪规则，只取消开窗重叠的加速。L11 沿用'))
  manifest.parent=manifest.experiment
  manifest.experiment=identity
  manifest.viewer=hash([manifest.viewer,runner['control.mjs'],runner['overlap.js']])
  manifest.build=hash(manifest.files)
  store.set('/manifest.json',Buffer.from(JSON.stringify(manifest)))
  return {app,serve,identity}
}
if(import.meta.main){
  const {app,serve,identity}=await control()
  const server=serve(Number(process.argv[3]??5206),app)
  await once(server,'listening')
  console.log(server.address().port,identity)
}
