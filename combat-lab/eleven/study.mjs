import assert from 'node:assert/strict'
import {load,previous,out,hash,trials} from './where.mjs'
import {meeting,sizes} from './layout.mjs'
import {single} from './review.mjs'
const {check}=await load('combat-lab/balance/audit.mjs')
const {presets,plans}=await load('orders.js')
const mode=process.argv[3],idx=Number(mode.at(-1)),jobs=[]
function add(id,input,keys=['K','L11'],detail={},prior){
  assert(input&&!jobs.some(j=>j.id===id))
  jobs.push({id,input,keys,detail,prior})
}
if(/^(mass|small|fresh|blind|mix)[0-5]$/.test(mode)||['fort','matrix','arrows','dense','cavalry','probe'].includes(mode)){
  const variants={probe:['K','L11','tempo11','rank11'],dense:['K','L11','tempo11'],cavalry:['K','L11','tempo11','wide11']}
  for(const row of previous(mode).rows){
    const {id,input,k,held,pair,a,z,branches}=row
    add(id,input,variants[mode],{k,held,pair,a,z},branches.K)
  }
  if(mode==='probe')for(const [id,t] of Object.entries(trials))if(t.group==='第十一轮联合验证')add(id,t.input,['K','L11','rank11','tempo11','advance11'])
}else if(/^sizes[0-5]$/.test(mode)){
  for(const [i,row] of previous('mass'+idx).rows.filter(r=>!r.held).entries()){
    const seed=53311+idx*401+i*79
    for(const size of [20,60,100])add('s'+size+'_'+seed,{...row.input,counts:sizes[size],seed},undefined,{size,pair:row.pair})
  }
}else if(/^force[0-5]$/.test(mode)){
  const [name,counts]=Object.entries(presets)[idx]
  for(const [i,pair] of [[0,1],[7,4]].entries()){
    add(name+i,{native:true,seed:58831+i*227,rules:pair.map(k=>plans[k]),counts,ticks:2400},undefined,{name,pair})
  }
}else if(/^meet[0-5]$/.test(mode)){
  const size=[34,60,100][idx%3],seed=idx<3?65371:65789
  for(const [name,lead,open,tight] of [['shield',false],['tight',true,false,true],['open',true,true],['pike',true]]){
    add(name+size+'_'+seed,meeting(size,seed,lead,open,tight),undefined,{name,size})
  }
}else throw Error(mode)
const state=out(mode),rows=[],begin=performance.now()
const count={inputs:jobs.length,triples:0,verify:0,steps:0}
for(const {id,input,keys,detail,prior} of jobs){
  const before=hash(input),branches={}
  for(const key of keys){
    if(key==='K'&&prior&&input.native){
      const r=single(input,key)
      for(const name of ['hash','notes','stats','extra'])assert.deepEqual(JSON.parse(JSON.stringify(r[name])),prior[name],id+name)
      count.verify++
      branches.K=prior
      continue
    }
    const r=branches[key]=check(input,key,mode+'/'+id+'/'+key)
    if(key==='K'&&prior)assert.deepEqual(JSON.parse(JSON.stringify(r)),prior,id)
    if(input.native)assert(r.stats.reason)
    count.triples++;count.steps+=r.stats.ticks
  }
  assert.equal(hash(input),before)
  rows.push({id,input,...detail,branches})
}
state('series.json',{mode,count,rows,design:hash(jobs.map(({prior,...job})=>job))})
console.log(mode,count,Math.round(performance.now()-begin))
