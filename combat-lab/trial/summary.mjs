import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {sha,meta,out} from './identity.mjs'
import {variants} from './rules.js'
import {assets} from './server.mjs'

const evidence={}
function load(i,name){
  const bytes=readFileSync(join(process.argv[i],name))
  evidence[name]=sha(bytes)
  return JSON.parse(bytes)
}
const data=load(2,'cases.json'),pose=load(3,'poses.json'),web=load(4,'browser.json')
for(const h of [data.meta.build,pose.build,web.build])assert.equal(h,meta.build)
assert.equal(web.app,assets().manifest.build)
assert.equal(web.errors.length,0)
for(const [name,h] of Object.entries(web.shots))
  assert.equal(sha(readFileSync(join(process.argv[4],name+'.png'))),h)
const table=Object.values(data.cases)
const count=(x,fn=r=>r.code)=>{
  const c={}
  for(const row of x){const k=fn(row);c[k]=(c[k]??0)+1}
  return c
}
const comparisons=Object.fromEntries(Object.keys(variants).map(k=>{
  function compare(group){
    const different=group.filter(c=>c.pairs[k].hp!==-1)
    const ended=group.filter(c=>c.branches.V.hp.some((v,i)=>c.branches[k].hp[i]!==v))
    const n=group.flatMap(c=>c.branches[k].notes)
    const closed=n.filter(r=>!['start','lock'].includes(r.code))
    const hits=closed.filter(r=>r.block!=null)
    const timing=part=>count(hits.filter(part),r=>r.tick-r.start+1)
    const first=group.map(c=>c.branches[k].events.find(e=>e[4]))
    return {size:group.length,changedHP:different.length,changedFinal:ended.length,
      changedEvent:group.filter(c=>c.pairs[k].event!==-1).length,
      changedPose:group.filter(c=>c.pairs[k].pose!==-1).length,
      openings:first.filter(Boolean).length,openedByStep10:first.filter(e=>e?.[0]<=10).length,
      started:n.filter(r=>r.code==='start').length,resolved:closed.length,
      outcomes:count(closed),modes:count(closed,r=>r.mode),byAction:Object.fromEntries(
        [...new Set(closed.map(x=>x.mode))].map(m=>[m,count(closed.filter(x=>x.mode===m))])),
      edge:count(hits.filter(r=>r.hit.edge),r=>r.hit.edge.type),
      grazes:hits.filter(r=>r.hit.graze).length,
      guardTiming:timing(r=>r.clip<=6),pikeTiming:timing(r=>r.clip>6)}
  }
  return [k,{all:compare(table),reserved:compare(table.filter(c=>c.group==='新增保留'))}]
}))
const byCase={}
for(const [key,c] of Object.entries(data.cases)){
  byCase[key]={}
  for(const [k,b] of Object.entries(c.branches)){
    const total=hp=>hp.reduce((a,x)=>a+x,0)
    const red=c.input.red.length
    byCase[key][k]={first:b.events.find(e=>e[4])??null,end:[total(b.hp.slice(0,red)),total(b.hp.slice(red+1,-1))],
      delta:c.pairs[k],hits:b.events.filter(e=>e[4]).length}
  }
}
const save=out('summary')
save('summary.json',{head:meta.head,build:meta.build,base:meta.base.build,engine:meta.base.engine,table:meta.trajectory,
  node:process.version,evidence,counts:data.counts,cost:data.cost.stats,checks:data.examples,
  calibration:pose.calibration,timing:pose.timing,observed:pose.byMode,shield:pose.shield,web,comparisons,byCase})
console.log(meta.build,web.app)
console.table(Object.fromEntries(Object.entries(comparisons).map(([k,x])=>
  [k,[x.all.changedHP,x.all.changedFinal,x.reserved.changedHP,x.all.openedByStep10]])))
