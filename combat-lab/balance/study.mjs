import {cpus,release} from 'node:os'
import assert from 'node:assert/strict'
import {plans,roster} from '../../orders.js'
import {meta,out,hash} from '../trial/identity.mjs'
import {trials} from '../trial/cases.js'
import {tests} from './options.js'
import {probeIds,grid,crossing,stopping} from './layouts.js'
import {check} from './audit.mjs'

const mode=process.argv[2]
const jobs=[]
function add(entry,variants){
  assert(!jobs.some(x=>entry.id===x.id),entry.id)
  jobs.push({...entry,variants})
}
const v=['G','H']
if(mode==='probe'){
  for(const key of new Set([...probeIds,'bothHeavy','stopBow','charge','checked','rideThrough','posthumous','tradeAir','unseat',
    'looseHorse','rideRear','rideRight','rideLeft','kite','passage','wall','mixed','battle','depthSet','riderBlade','point',
    'screen','offlane','cover','arcHigh','hurt','short','duel','lineFight','lines'])){
    add({key,id:key,input:trials[key].input},['A','F','G',...Object.keys(tests)])
  }
  for(const [i,c] of [...crossing(false),...crossing(true)].entries()){
    for(const row of [c,stopping(c)])
      add({...row,id:row.key+i},['F','G','bowTune','bowRead','rain','H','freeAim','wideTrack','linear','longLead'])
  }
}else if(mode==='grid'||mode==='hold'){
  const held=mode==='hold'
  for(const c of grid(trials,held)){
    const k=c.key
    const combos={
      battle:['A','F','sight','rain','tunnel','spread','pile','steady','flatArc','fullRest','lightRide','rushed'],
      allFive:['A','F','sight','rain','tunnel','spread','pile','steady','flatArc','fullRest','lightRide','rushed'],
      wingFive:['A','F','sight','rain','tunnel','spread','pile','steady','flatArc','fullRest','lightRide','rushed'],
      focusOrder:['salvo','pile','bowTune'],bowRank:['bowArc','rain','flatArc'],scatterRank:['bowArc','rain','flatArc'],
      packed:['fullRest','rushed'],shiftRow:['fullRest','rushed'],lane:['fullRest','rushed']
    }
    add({...c,id:k+'_'+c.seed},[...v,...(combos[k]??['A','lightRide','reins','fullRest']),...(jIsMixed(k)?['linear']:[])])
  }
}else if(mode==='native'||mode==='mass'){
  const full=mode==='mass'
  const pairs=full?[[0,1,17],[2,10,43]]:[[0,1,17],[2,3,43],[4,5,131],[6,7,71],[8,9,211],[10,11,647],
    [1,10,811],[3,4,863],[0,2,919],[9,6,991],[7,11,107],[8,5,157]]
  for(const [a,z,seed] of pairs){
    const input={native:true,seed,ticks:2400,counts:full?roster:[4,4,4,2,2],rules:[plans[a],plans[z]]}
    add({id:'match'+a+'_'+z,key:'match',input,pair:[a,z]},full?['A','G','H']:['A','G','H','lightRide','rushed','steady'])
  }
}else throw Error('choose probe, grid, hold, native or mass')
const save=out(mode),rows=[],begin=performance.now()
for(const j of jobs){
  const branches={}
  for(const k of j.variants)branches[k]=check(j.input,k,j.id+'/'+k)
  rows.push({...j,branches})
}
const main=rows.flatMap(r=>Object.values(r.branches))
const count={inputs:rows.length,runs:main.length,steps:main.reduce((a,r)=>a+r.stats.ticks,0)}
save('series.json',{mode,build:meta.build,engine:meta.base.engine,previous:meta.previous,node:process.version,cpu:cpus()[0].model,
  os:release(),count,design:hash(jobs),rows})
console.log(mode,JSON.stringify(count),Math.round(performance.now()-begin))
function jIsMixed(key){return ['battle','allFive','wingFive'].includes(key)}
