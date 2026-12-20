import {readFileSync,readdirSync,writeFileSync,mkdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {page} from './page.mjs'

const root=fileURLToPath(new URL('../../',import.meta.url))
const work=join(root,'.work'),prior=join(work,'combat-flight-1797676714755')
const read=f=>readFileSync(join(prior,f)),base=JSON.parse(read('trial.json'))
const sha=data=>createHash('sha256').update(data).digest('hex')
const hash=x=>sha(JSON.stringify(x))
assert.equal(base.build,'b9d008e665fa7eb152b593152e1e6761a8e7bec5d1d4177888aeb79ce7cb708b')
assert.equal(hash(base.files),base.build)
assert.equal(hash(base.base.files),base.base.build)
assert.equal(hash(base.base.engineFiles),base.base.engine)
assert.equal(base.node,process.version)
const old=readFileSync(join(root,'.experiments/flight-checks-1797676720709/cases.json'))
assert.equal(sha(old),'9cecb0c4573375c7478268c0a6610f30badf64397a9f2897b7f0f9df934d9293')
const data=JSON.parse(old)
assert.equal(data.build,base.build)
const dir=resolve(work,'combat-balance-'+Date.now()),files={}
mkdirSync(dir)
function put(f,bytes){
  assert(/^(?:[\w-]+\/)*[\w.-]+\.(?:js|mjs|css|html|json|md|glb)$/.test(f),f)
  const path=join(dir,f)
  mkdirSync(join(path,'..'),{recursive:true})
  writeFileSync(path,bytes,{flag:'wx'})
  assert.equal(sha(readFileSync(path)),sha(bytes),f)
  files[f]=sha(bytes)
}
function adapt(f,source){
  let s=source.toString()
  function sub(x,y){
    assert.equal(s.split(x).length,2,f+' '+x)
    s=s.replace(x,()=>y)
  }
  if(f==='sim.js'){
    s="import * as balance from './combat-lab/balance/balance.js'\n"+s
    sub('function move(b, u, live) {','function move(b, u, live, choices) {')
    sub('else move(b, u, live)','else move(b, u, live, choices)')
    sub('  for (let u of live)\n    if (down(u)) slide(b, u)','  const choices=b.trial?.balance?.reserve?balance.allocation(b,live):null\n  for (let u of live)\n    if (down(u)) slide(b, u)')
    sub('b.trial?.balance?.reserve?balance.allocation', 'b.trial?.balance?balance.allocation')
    sub('    u.wind = wind','    if(choices)target=balance.select(b,u,target,choices)\n    u.wind = wind')
    sub('    u.ready = b.tick + cycle','    u.ready = b.tick + (b.trial?.balance?.rush?Math.round(.85*cycle):cycle)')
    sub('  let n = hash(b.seed','  if(b.trial?.balance){mark=balance.trim(u,v,mark,b.trial.balance);ticks=balance.timeOfFlight(b,u,v,mark,ticks)}\n  let n = hash(b.seed')
    const shot='shotPoint(u, mark, ticks / hz, 2 * n - 1, 2 * hash(n * 4294967296) - 1)'
    sub(shot,'balance.scatter(b.trial?.balance,u,mark,ticks/hz,'+shot+')')
    sub('  let hits = []','  const firstDamage=b.events.length\n  let hits = []')
    sub('  if (fallen.length || b.tick >= limit) {','  if(b.trial?.balance)balance.aftermath(b,live,firstDamage)\n  if (fallen.length || b.tick >= limit) {')
  }else if(f==='combat-lab/flight/close.js'){
    sub("raw:23+bonus","raw:23+Math.round(bonus*(b.trial.balance?.bonus??1))")
  }else if(f==='combat-lab/trial/run.js'){
    sub("version:variants[key].field?","version:variants[key].balance?'trial/7':variants[key].field?")
  }else if(f==='combat-lab/trial/rules.js'){
    s+="\nimport {branch,names} from '../balance/options.js'\nObject.assign(variants,branch(variants.G))\nObject.assign(labels,names)\n"
  }else if(f==='combat-lab/cases.js'){
    sub("  if(s==='full')","  if(s?.native)return init(s.seed,...s.rules,s.counts,s.other??s.counts)\n  if(s==='full')")
  }else if(f==='combat-lab/trial/cases.js'){
    s+="\nimport {addCases} from '../balance/layouts.js'\naddCases(trials)\n"
  }else if(f==='combat-lab/trial/identity.mjs'){
    sub('field-trial/6','field-trial/7')
    sub("'flight-'+label","'balance-'+label")
  }else if(f==='combat-lab/trial/server.mjs'){
    sub('??5196','??5198')
    sub('  const manifest={',"  for(const f of ['options','layouts','balance','stats','board'])put('combat-lab/balance/'+f+'.js')\n  put('combat-lab/balance/board.css')\n  const manifest={")
  }else if(f.startsWith('combat-lab/trial/')&&/\/(view.js|index.html)$/.test(f)){
    return page(f,s)
  }else return source
  return s
}
for(const [name,digest] of Object.entries(base.files)){
  const bytes=read(name)
  assert.equal(sha(bytes),digest,name)
  put(name,adapt(name,bytes))
}
for(const name of readdirSync(import.meta.dirname).sort())if(/^[\w-]+\.(?:m?js|css)$/.test(name))
  put('combat-lab/balance/'+name,readFileSync(join(import.meta.dirname,name)))
const gold=Object.fromEntries(Object.entries(data.cases).map(([k,r])=>[k,{input:r.input,
  branches:Object.fromEntries(['A','F','G'].map(v=>[v,{hash:r.branches[v].hash,notes:hash(r.branches[v].notes)}]))}]))
put('sixth.json',JSON.stringify(gold))
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim()
const meta={...base,format:'field-trial/7',files,build:hash(files),previous:base.build,
  head:git('rev-parse','HEAD'),status:git('status','--short','--branch')}
writeFileSync(join(dir,'trial.json'),JSON.stringify(meta,null,2),{flag:'wx'})
console.log(dir)
