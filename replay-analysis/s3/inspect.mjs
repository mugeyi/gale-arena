// Read-only companion. Never imports the kernel or session. No new match is opened.
import assert from 'node:assert/strict'
import {serialize} from 'node:v8'
import {authenticate,bytes,sha,jsonHash} from './identity.mjs'
import {markdown} from './query.mjs'

const base='replay-analysis/evidence-s3-final/'
const load=f=>bytes(base+f)
const get=f=>JSON.parse(load(f))
const summary=get('summary.json')
assert.equal(sha(load('summary.json')),'7fa680d879213774f96747d9da8f6c6519deab45dc740518daaca06ca6b62a1d')
for(const [name,file] of Object.entries(summary.files)){
  const raw=load(name)
  assert.equal(file.bytes,raw.length,name)
  assert.equal(file.sha256,sha(raw),name)
}
const {baseline,verification,...pins}=get('identity.json')
assert.deepEqual(pins,authenticate())
for(const [file,h] of Object.entries(verification)) assert.equal(sha(bytes('replay-analysis/s3/'+file)),h)
const prior=bytes('replay-analysis/evidence-s3/ledger.ndjson')
assert.equal(sha(prior),'311f3e9e7ae221976bd9f858aa7eaf4870026c51e370eebf714ad094b7815545')
assert(load('ledger.ndjson').subarray(0,prior.length).equals(prior))
let starts=0,steps=0
const pending=new Map()
for(const line of load('ledger.ndjson').toString().trim().split('\n')){
  const {name,id,phase,reserved,steps:n}=JSON.parse(line)
  if(phase==='before-init'){
    assert.equal(id,++starts)
    pending.set(id,{name,reserved})
  }else{
    assert.equal(phase,'complete')
    assert.equal(pending.get(id).name,name)
    assert(n>=0 && n<=pending.get(id).reserved)
    pending.delete(id)
    steps+=n
  }
  assert(starts<=24 && steps+[...pending.values()].reduce((s,p)=>s+p.reserved,0)<=36000)
}
assert.deepEqual([starts,steps,pending.size],[24,35070,0])
const samples=get('samples.json')
for(const {name,r} of samples){
  const audit=get(name+'-audit.json')
  assert.equal(audit.key,jsonHash(audit.identity))
  assert.equal(r.key,audit.key)
  assert.equal(audit.matchDigest,audit.repeatDigest)
  assert.equal(audit.sourceAfter,audit.identity.sha256)
  assert.equal(audit.frames,audit.through+1)
}
const a=JSON.parse(bytes('replay-analysis/evidence-s3/OO-audit.json')), b=get('OO-audit.json')
for(const k of ['reportHash','through','commands','personSteps','issued','endSteps','result','sourceAfter'])
  assert.deepEqual(a[k],b[k],k)
const dense=[1,2,3], allocated=Array(3)
allocated[0]=1; allocated[1]=2; allocated[2]=3
assert.deepEqual(dense,allocated)
const item=process.argv[2]
if(item===undefined){
  console.log(JSON.stringify({baseline,files:Object.keys(summary.files).length,starts,steps,
    OO:{reportEqual:true,streamEqual:a.stream===b.stream,
      binaryCounterexample:[dense,allocated].map(v=>serialize(v).toString('hex'))},
    samples:samples.map(({label,name,q},index)=>({index,label,name,q}))},null,2))
}else{
  assert(/^\d+$/.test(item) && samples[item])
  const r=samples[item].r
  console.log(process.argv[3]==='--json'?JSON.stringify(r,null,2):markdown(r))
}
