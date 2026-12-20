import {cpus,release} from 'node:os'
import assert from 'node:assert/strict'
import {plans,roster} from '../../orders.js'
import {meta,out,hash} from '../trial/identity.mjs'
import {trials} from '../trial/cases.js'
import {probeIds,grid,crossing,stopping} from '../balance/layouts.js'
import {check} from '../balance/audit.mjs'
import {names8} from './options.js'

const mode=process.argv[2],jobs=[]
function add(entry,variants){
  assert(!jobs.some(x=>entry.id===x.id)&&entry.input,entry.id)
  jobs.push({...entry,variants})
}
const v=['H','I']
const controls=['oldPose','oldSpread','rawSpread','oldGroup','freeGroup','oldBreak','oldGap','oldRide','noTrim']
if(mode==='probe'){
  const chosen=new Set([...probeIds,'bothHeavy','stopBow','charge','checked','rideThrough','posthumous','tradeAir','unseat',
    'looseHorse','rideRear','rideRight','rideLeft','kite','passage','wall','mixed','battle','depthSet','riderBlade','point',
    'screen','offlane','cover','arcHigh','hurt','short','duel','lineFight','lines','opposed','farPike','front','closePike','ranks'])
  for(const [key,c] of Object.entries(trials))if(chosen.has(key)||c.group==='第八轮验收')
    add({key,id:key,input:c.input},['A','G','H',...Object.keys(names8)])
  for(const [i,c] of [...crossing(false),...crossing(true)].entries()){
    for(const row of [c,stopping(c)])
      add({...row,id:row.key+i},[...v,'oldSpread','rawSpread','noTrim','fine8'])
  }
}else if(mode==='grid'||mode==='hold'){
  for(const c of grid(trials,mode==='hold')){
    const k=c.key
    const variants=['battle','allFive','wingFive'].includes(k)?controls:
      ['packed','shiftRow','lane'].includes(k)?['oldGap','oldPose','thinGap']:
      k.endsWith('Cav')?['oldRide','oldPose']:['oldGroup','freeGroup','noTrim','oldSpread','rawSpread']
    add({...c,id:k+'_'+c.seed},[...v,'currentPose',...variants])
  }
}else if(mode==='horse'){
  for(const k of ['horseFront','horseSide','horseAway','crossRide','charge','checked','opposed','rideThrough'])
    for(const d of [0,.1,.2,.3,.4,.5,.6,.7])for(const z of [0,.29]){
      const input=structuredClone(trials[k].input)
      input.red[0][1]-=d
      input.red[0][2]=(input.red[0][2]??0)+z
      add({key:k,id:k+d+'_'+z,input},[...v,'oldRide'])
    }
}else if(/^(small|mass)[0-5]$/.test(mode)){
  const full=mode.startsWith('mass')
  const pairs=full?[[0,1,17],[2,10,43],[3,4,131],[5,6,71],[7,8,211],[9,11,647],
    [1,8,811],[3,10,863],[0,5,919],[9,6,991],[7,11,107],[2,4,157]]:
    [[0,1,17],[2,3,43],[4,5,131],[6,7,71],[8,9,211],[10,11,647],
    [1,10,811],[3,4,863],[0,2,919],[9,6,991],[7,11,107],[8,5,157]]
  const shard=+mode.at(-1)
  for(const [i,[a,z,base]] of pairs.entries())if(i%6===shard)for(const held of [0,1]){
    const seed=held?3001+137*i:base
    const input={native:true,seed,ticks:2400,counts:full?roster:[4,4,4,2,2],rules:[plans[a],plans[z]]}
    const variants=full?[...v]:[...v,...(held?[]:['G',...controls])]
    add({id:'match'+a+'_'+z+'_'+seed,key:'match',input,pair:[a,z],held},variants)
  }
}else throw Error('probe | grid | hold | horse | small0..5 | mass0..5')
const save=out(mode),rows=[],begin=performance.now()
for(const j of jobs){
  const branches={}
  for(const k of j.variants){
    const r=branches[k]=check(j.input,k,j.id+'/'+k)
    if(j.input.native)assert(r.stats.reason!=null)
  }
  rows.push({...j,branches})
}
const main=rows.flatMap(r=>Object.values(r.branches))
const count={inputs:rows.length,runs:main.length,steps:main.reduce((a,r)=>a+r.stats.ticks,0)}
save('series.json',{mode,build:meta.build,engine:meta.base.engine,previous:meta.previous,node:process.version,cpu:cpus()[0].model,
  os:release(),count,design:hash(jobs),rows})
console.log(mode,JSON.stringify(count),Math.round(performance.now()-begin))
