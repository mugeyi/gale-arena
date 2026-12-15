import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {version} from '../facts.js'

export const sha = v => createHash('sha256').update(v).digest('hex')
export const jsonHash = v => sha(JSON.stringify(v))
export const bytes = path => readFileSync(new URL('../../'+path,import.meta.url))
const digest='636183a1447448fd1c791e2eb01e2b0c2eebf44f842a532b871020e9980dfb7a'
const manifests={
  'm43-round1/manifest.json':'60ad010dddf91ee52803b7003b9fec45871ef92ddc793c4fed31b20892fcc745',
  'm43-round3/manifest.json':'8fb7c4ae537764949121e5d2a5464b92b74006532f52075e4714a8ec8622227e',
  'replay-analysis/evidence-fix/checks/verification.json':'3cc4f457090afb5ce885a6efa6b3518dcb6d26423a553f3bf7f7fb6f121659b4'
}
export function authenticate(){
  const [one,three,evidence]=Object.entries(manifests).map(([file,hash])=>{
    const raw=bytes(file)
    assert.equal(sha(raw),hash,file)
    return JSON.parse(raw)
  })
  const engine=Object.fromEntries(Object.keys(one.engines).map(f=>[f,sha(bytes(f))]))
  assert.equal(Object.keys(engine).length,16)
  assert.deepEqual(engine,one.engines)
  assert.deepEqual(engine,three.engine)
  for(const h of [one.engine,three.engineHash,jsonHash(engine)]) assert.equal(h,digest,'kernel')
  const runtime={node:process.version,v8:process.versions.v8,arch:process.arch,platform:process.platform}
  for(const m of [one,three]){
    for(const [k,v] of Object.entries(runtime)) if(Object.hasOwn(m,k)) assert.equal(m[k],v,k)
    assert.equal(m.node,runtime.node)
    assert.equal(m.movementVersion,1)
    assert.equal(m.rules,'gale-m4/3')
    assert.equal(m.api,'gale-plan/5')
  }
  const sources={}
  for(const [i,id] of ['OO','DD','GP','RL'].entries()){
    const {path,shaBefore,shaAfter}=evidence.stats[i+1]
    assert.equal(shaBefore,shaAfter)
    assert.equal(sha(bytes(path)),shaBefore,path)
    sources[id]={path,sha256:shaBefore,round:i<2?1:3}
  }
  const files=['identity.mjs','session.mjs','history.mjs','query.mjs'].map(n=>'replay-analysis/s3/'+n)
  for(const n of ['facts','index','single','events','groups','competition']) files.push('replay-analysis/'+n+'.js')
  const modules=Object.fromEntries(files.map(f=>[f,sha(bytes(f))]))
  const common={kernel:digest,runtime,analysis:'replay-history/1',static:version,
    analyzerHash:jsonHash(modules),projection:'M472-10/v1',scope:'internal-review/S0-S3',movementVersion:1}
  return {common,manifests,engine,modules,sources,historicalRuntimeKeys:{1:['node'],3:Object.keys(runtime)}}
}

export function identify(raw,expected){
  const file=JSON.parse(raw)
  assert(file.version===10 && file.ruleset===63 && file.movementVersion===1,'unsupported replay identity')
  assert.equal(sha(raw),expected,'unregistered replay bytes')
  return file
}
