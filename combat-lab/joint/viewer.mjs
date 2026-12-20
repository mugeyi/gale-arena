// Only presentation bytes change. The exported build and rules still
// identify the original sealed experiment. Record a separate viewer digest.
import {once} from 'node:events'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

export async function viewer(root){
  const load=f=>import(pathToFileURL(join(root,f)))
  const {meta,sha,hash}=await load('combat-lab/trial/identity.mjs')
  assert.equal(meta.format,'field-trial/9')
  const {assets}=await load('combat-lab/trial/server.mjs'),app=assets()
  const {serve}=await load('combat-lab/serve.mjs')
  function replace(file,edits){
    const path='combat-lab/'+file
    let s=app.store.get('/'+path).toString()
    for(const [find,body] of edits){
      assert.equal(s.split(find).length,2,find)
      s=s.replace(find,()=>body)
    }
    const data=Buffer.from(s)
    app.store.set('/'+path,data)
    app.manifest.files[path]=sha(data)
  }
  replace('trial/view.js',[
    ['LAB 08','LAB 09'],
    ["?k:'loftLine'","?k:'captainCut'"],
    ['e.target===n.target&&e.damage)','e.target===n.target&&(e.damage||e.horse))'],
    ["(event?'　−'+event.damage:'')","(event?'　'+(event.horse?'马':'')+'−'+(event.horse||event.damage):'')"],
    ['if(n.balance){a.push(decision(n,actor));continue}',"if(n.balance){a.push(decision(n,actor));continue}\n    if(n.code==='holdFire')continue"],
    ["u.wind?'起手':u.ready", "u.fall&&!u.up?'落马 · 待起身':u.change&&!u.change.cancel&&u.pending?'换装中':u.wind?'起手':u.ready"]
  ])
  replace('flight/readout.js',[
    ["const extra=n.code==='prepare'?",`const extra=h?.edge?' · '+({flat:'拍击',slow:'迟滞',slide:'滑擦',uncertain:'刃向未定',trueEdge:'正刃',falseEdge:'反刃',thrust:'直刺'}[h.edge.type])+' ×'+h.edge.cap:n.code==='prepare'?`],
    ['const w=weapon(s,u,t,step)',`const w=weapon(s,u,t,step)
      if(s.pull)detail+='　·　试验缩握 '+s.pull.toFixed(2)+' m'`]
  ])
  app.manifest.viewer=sha(readFileSync(import.meta.filename))
  app.manifest.build=hash(app.manifest.files)
  app.store.set('/manifest.json',Buffer.from(JSON.stringify(app.manifest)))
  return {app,serve}
}
if(import.meta.main){
  const {app,serve}=await viewer(resolve(process.argv[2]))
  const server=serve(Number(process.argv[3]??5202),app)
  await once(server,'listening')
  console.log('http://127.0.0.1:'+server.address().port+'/',app.manifest.build)
}
