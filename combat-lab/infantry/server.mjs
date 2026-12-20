import {once} from 'node:events'
import {serve} from '../serve.mjs'
import {meta,read,sha,hash} from './identity.mjs'
import {load,summary} from './summary.mjs'

// Frozen loopback-only GET/HEAD server. No filesystem path comes from the URL.
export function assets(root,pose){
  const data=load(root,pose)
  const store=new Map(),files={}
  function put(path,bytes){
    files[path]=sha(bytes)
    store.set('/'+path,bytes)
  }
  for(const f of Object.keys(meta.base.files)){
    if(['combat-lab/app.js','combat-lab/index.html','combat-lab/style.css'].includes(f))continue
    put(f,read(f))
  }
  const folder='combat-lab/infantry/'
  for(const f of ['fixtures.js','geometry.js','profiles.js','judge.js','edge.js','viewer.js','plot.js','style.css'])
    put(folder+f,read(folder+f))
  put('combat-lab/index.html',read(folder+'index.html'))
  const records=Object.fromEntries(data.poses.rows.map(p=>[p.key+'.'+p.i,p]))
  const details=summary(data)
  put('table.json',Buffer.from(JSON.stringify(data.table)))
  put('observed.json',Buffer.from(JSON.stringify(records)))
  put('summary.json',Buffer.from(JSON.stringify(details)))
  const manifest={format:'infantry-lab/3',engine:meta.base.engine,source:meta.base.build,
    head:meta.base.head,experiment:meta.build,build:hash(files),table:details.table,files}
  store.set('/manifest.json',Buffer.from(JSON.stringify(manifest)))
  return {store,manifest,data}
}
if(import.meta.main){
  const [root,pose,port]=process.argv.slice(2)
  const app=assets(root,pose)
  const server=serve(Number(port??5190),app)
  await once(server,'listening')
  console.log('http://127.0.0.1:'+server.address().port+'/',app.manifest.build)
}
