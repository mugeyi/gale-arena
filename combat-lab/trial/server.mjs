import {once} from 'node:events'
import {serve} from '../serve.mjs'
import {meta,read,sha,hash} from './identity.mjs'

export function assets(){
  const store=new Map(),files={}
  function put(f,from=f){
    const data=read(from)
    store.set('/'+f,data)
    files[f]=sha(data)
  }
  for(const f of Object.keys(meta.base.files))
    if(!/^combat-lab\/(app.js|index.html|style.css)$/.test(f))put(f)
  for(const f of ['geometry','profiles','judge','edge','fixtures'])put('combat-lab/infantry/'+f+'.js')
  for(const f of ['rules.js','keys.js','cases.js','sweep.js','run.js','phase.js','view.js','style.css'])
    put('combat-lab/trial/'+f)
  put('combat-lab/index.html','combat-lab/trial/index.html')
  const manifest={format:meta.format,experiment:meta.build,engine:meta.base.engine,
    source:meta.base.build,trajectory:meta.trajectory,files,build:hash(files)}
  store.set('/manifest.json',Buffer.from(JSON.stringify(manifest)))
  return {store,manifest}
}
if(import.meta.main){
  const app=assets()
  const server=serve(Number(process.argv[2]??5192),app)
  await once(server,'listening')
  console.log('http://127.0.0.1:'+server.address().port+'/',app.manifest.build)
}
