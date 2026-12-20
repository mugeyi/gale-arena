import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {extname} from 'node:path'
import {sources} from '../source-inputs.js'
import {rigFiles} from './files.mjs'
const base=new URL('../',import.meta.url)
const sha=b=>createHash('sha256').update(b).digest('hex')
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.glb':'model/gltf-binary'}

// Serve only the declared browser dependency closure, captured in memory once.
// Other windows can save models mid-session without mixing versions on reload.
export function snapshot(){
  const app=sources(['combat-lab/app.js','combat-lab/wrist.js'])
  const engineFiles=sources(['cup.js','league.js','sim.js'])
  const three=['build/three.module.js','build/three.core.js',
    ...['loaders/GLTFLoader','utils/BufferGeometryUtils','utils/SkeletonUtils','controls/OrbitControls']
      .map(s=>'examples/jsm/'+s+'.js')].map(s=>'node_modules/three/'+s)
  const store=new Map(),files={}
  for(const f of ['combat-lab/index.html','combat-lab/style.css',...Object.keys(app),...rigFiles,...three]){
    const data=readFileSync(new URL(f,base))
    const digest=sha(data)
    if((app[f]&&digest!==app[f]) || (engineFiles[f]&&digest!==engineFiles[f]))throw Error('加载时文件发生变化，请重试 '+f)
    files[f]=digest
    store.set('/'+f,data)
  }
  const engine=sha(JSON.stringify(engineFiles))
  const build=sha(JSON.stringify(files))
  const version=f=>JSON.parse(readFileSync(new URL(f,base))).version
  let head=null
  try {head=execFileSync('git',['rev-parse','HEAD'],{cwd:base,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()} catch {}
  const manifest={head,engine,build,node:process.version,platform:process.platform,arch:process.arch,
    version:version('package.json'),three:version('node_modules/three/package.json'),files,engineFiles}
  store.set('/manifest.json',Buffer.from(JSON.stringify(manifest,null,2)))
  return {store,manifest}
}
export function serve(port=5188,assets=snapshot()){
  if(!Number.isInteger(port)||port<0||port>65535)throw Error('端口无效')
  const server=createServer((req,res)=>{
    const file=req.url.split('?')[0]
    const path=file==='/'?'/combat-lab/index.html':file
    const bytes=assets.store.get(path)
    if(!bytes || !['GET','HEAD'].includes(req.method) || req.headers.host!=='127.0.0.1:'+server.address().port)
      return res.writeHead(404).end()
    res.writeHead(200,{'Content-Type':mime[extname(path)],'Content-Length':bytes.length,
      'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
    res.end(req.method==='GET'?bytes:undefined)
  })
  return server.listen(port,'127.0.0.1')
}
if(import.meta.main){
  const app=snapshot()
  const server=serve(Number(process.argv[2]??5188),app)
  server.on('listening',()=>console.log('将弈 · 战斗实验场  http://127.0.0.1:'+server.address().port+'/  '+app.manifest.build))
  server.on('error',e=>{console.error(e.code==='EADDRINUSE'?'端口已占用，可以运行 node combat-lab/serve.mjs 0 分配独立端口':e);process.exitCode=1})
}
