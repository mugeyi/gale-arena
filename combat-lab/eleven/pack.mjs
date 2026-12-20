import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {root,base,meta,changed,read,sha,hash,runner} from './where.mjs'
import {snapshot} from '../serve.mjs'
assert.equal(root,base)
const current=snapshot().manifest
assert.equal(current.engine,meta.base.engine)
assert.equal(current.build,meta.base.build)
const copy=new Map(Object.keys(meta.files).map(f=>[f,read(f)]))
function edit(path,edits,tail=''){
  let code=copy.get(path).toString()
  for(const [a,z] of edits){
    assert.equal(code.split(a).length,2,path+' '+a)
    code=code.replace(a,()=>z)
  }
  copy.set(path,code+tail)
}
const lab=(file,...args)=>edit('combat-lab/'+file,...args)
for(const name of ['rules','ranks','material','cases']){
  const f='combat-lab/eleven/'+name+'.js'
  assert(!copy.has(f));copy.set(f,readFileSync(f))
}
lab('trial/identity.mjs',[['field-trial/10','field-trial/11'],["'release-'","'eleven-'"]])
lab('trial/run.js',[["version:variants[key].test?", "version:variants[key].eleven?'trial/11':variants[key].test?"]])
// Import routing only. The original contact solver and the entire K
// geometry tree remain available and byte-identical.
const action='combat-lab/fit/actions.js'
const link="import {edgeTest} from '../trial/sweep.js'"
const redirect="import {edgeTest} from '../eleven/material.js'"
const solver=copy.get(action).toString()
assert.equal(solver.split(link).length,2)
const entry=solver.replace(link,redirect)
assert.equal(sha(entry.replace(redirect,link)),meta.files[action])
copy.set('combat-lab/fit/eleven.js',entry)
lab('trial/rules.js',[
  ['s.fit?resolveContact(b,u,live):scan(b,u,live)','s.fit?(b.trial.eleven?selectedContact:resolveContact)(b,u,live):scan(b,u,live)']
],`
import {resolveContact as selectedContact} from '../fit/eleven.js'
import {variants as extendEleven,labels as names11} from '../eleven/rules.js'
const incoming=extendEleven(variants.K)\nfor(const key of Object.keys(incoming))if(Object.hasOwn(variants,key))throw Error(key)\nObject.assign(variants,incoming)
Object.assign(labels,names11)
`)
lab('trial/cases.js',[],`
import {extend as eleven} from '../eleven/cases.js'
eleven(trials)
`)
edit('sim.js',[
  ['  if(b.trial?.test?.wall)readyLine(b,live)', '  if(b.trial?.test?.wall)readyLine(b,live)\n  if(b.trial?.eleven?.line)ranks(b,live)'],
  ['face=u.watch.axis;left=0;aim=false','face=u.watch.axis;if(!u.watch.advance)left=0;aim=false'],
  ['  if(b.trial?.test)exchange(b)','  if(b.trial?.eleven?.cadence)recoverAfter(b)\n  else if(b.trial?.test)exchange(b)']
],`\nimport {recoverAfter} from './combat-lab/eleven/rules.js'\nimport {ranks} from './combat-lab/eleven/ranks.js'\n`)
lab('balance/board.js',[
  ['const words={watch:',"const words={support:()=> '相邻枪兵 · 协同立定',braceStep:()=> '迎骑 · 延续前进',recover:()=>({overlap:'开窗重叠',clean:'有效接触',weak:'折减接触',guard:'盾面攻防'}[n.reason]+' · 再动 '+n.ready+' 步'),watch:"]
])
lab('trial/server.mjs',[
  ['??5204','??5205'],["  put('human-motion/joint/movement.js')",`  put('combat-lab/fit/eleven.js')
  for(const name of ['rules','ranks','material','cases'])put('combat-lab/eleven/'+name+'.js')
  put('human-motion/joint/movement.js')`]
])
lab('trial/index.html',[
  ['第十轮　／　接入评审','第十一轮　／　列枪与恢复'],
  ['J 为第九轮，','L 沿用 K 的几何判定，试验列枪协同和按接触恢复。J 为第九轮，']
])
const before=copy.get('combat-lab/trial/view.js').toString()
lab('trial/view.js',[
  ["l='J',r='K'","l='K',r='L11'"],
  ["['J','K','I','H',","['K','L11','J','I','H',...Object.keys(names11).filter(k=>k!=='L11'),"],
  [before.slice(before.indexOf('const examples='),before.indexOf('const modes=')),`const examples=[
    ['file11','枪排迎击','K','L11'],['screen11','前盾遮线','K','L11'],['runWall10','列枪','K','L11'],
    ['trade11','剑盾恢复','K','L11'],['captains','近身双将','K','L11'],['closeFiles','密阵','K','L11'],
    ['columnRide','冲锋','K','L11'],['changeLance','换装落马','K','L11'],['allFive','合战','K','L11']
  ]
`]
],`\nimport {labels as names11} from '../eleven/rules.js'\n`)
for(const [f,sum] of Object.entries(meta.files))if(!changed.includes(f))assert.equal(sha(copy.get(f)),sum,f)
const dir=resolve('.work','combat-eleven-'+Date.now()),files={}
mkdirSync(dir)
for(const [f,buf] of copy){
  mkdirSync(join(dir,f,'..'),{recursive:true})
  writeFileSync(join(dir,f),buf,{flag:'wx'})
  files[f]=sha(buf)
}
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
const manifest={...meta,format:'field-trial/11',parent:meta.build,
  head:git('rev-parse','HEAD'),status:git('status','--short','--branch'),pack:runner['pack.mjs'],files,build:hash(files)}
writeFileSync(join(dir,'trial.json'),JSON.stringify(manifest,null,2),{flag:'wx'})
console.log(dir)
console.log(manifest.build)
