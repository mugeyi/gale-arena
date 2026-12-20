import assert from 'node:assert/strict'
import {meta,out,hash} from '../trial/identity.mjs'
import {trials} from '../trial/cases.js'
import {tools} from './bake.mjs'
import {weapon,arrowAt} from './space.js'
import {hedge} from './close.js'
import {sub,len,quant} from '../infantry/geometry.js'
const root=new URL('../../',import.meta.url)
const {fileURLToPath}=await import('node:url')
const {track,run}=await tools(fileURLToPath(root))
const save=out('motion')
const mm=(a,b)=>a&&b?quant(1000*len(sub(a,b)),10):null
const keys=['bow','screen','offlane','cover','arcHigh','kite','rideLeft','rideRight','rideRear','tall','horseGate','shift','bowMove2',
  'hurt','abort','posthumous','checked','compact2','double','between','setWall','earlyWall','charge','loose','rear','opposed','point','pell','trot',
  'sabre','squeeze','riderBlade','horseSword','great','sabreright','sabreleft','wall','passage','rideThrough','battle',
  'depthSet','depthRide','depthSlot0','depthSlot2']
const rows=[],runs=[]
for(const key of keys){
  const compare=['G']
  if(['sabre','squeeze','riderBlade','horseSword'].includes(key))compare.push('native','borrow')
  if(['checked','double','compact2','between'].includes(key))compare.push('wait','longSet')
  if(['rideRear','rideLeft','rideRight'].includes(key))compare.push('freeSeat')
  for(const variant of compare){
    const r=run(trials[key].input,variant),observer=track(r)
    runs.push({key,variant,hash:hash(r.report)})
    for(const n of r.notes.filter(n=>n.field).slice(0,key==='battle'?70:250)){
      const {id,target,tick,mode}=n
      const base={key,variant,id,target,mode,tick,code:n.code,profile:n.key}
      if(n.code==='release'){
        const hit=r.notes.find(m=>m.id===id&&m.start===n.start&&m.mode==='shoot'&&m.hit)
        const at=hit?.hit.t??n.arrow.end
        if(at>r.last)continue
        for(const [stage,t] of [['release',tick],['travel',tick+1],['last',at-.002],['gone',at+.002]]){
          if(t>r.last||t<tick)continue
          const actual=observer.at(t,id),proxy=arrowAt(n.arrow,t)
          const flying=actual.kind==='飞箭'
          if(stage==='gone')assert(!flying,key+' arrow persisted')
          else assert(flying,key+' missing arrow '+t)
          rows.push({...base,stage,t,actual,proxy,err:flying?mm(actual.world,proxy):null,side:n.yaw,speed:n.pace})
        }
      }else if(mode!=='shoot'&&!['prepare','align'].includes(n.code)){
        if(!n.hit&&!['miss','drive'].includes(n.code))continue
        const t=n.hit?.t??tick,b=r.tape.seek(tick),u=b.units[id]
        if(!u.hp||t<=0||n.hit?.t<tick-1)continue
        const f=t-tick+1,s=u.field
        const active=mode==='hedge'?hedge(u,b.units[target],f,n.hit.rear,b.trial.field):weapon(s,u,t,f)
        const proxy=(active.blade??active.point).b
        const raw=mode==='hedge'?hedge(u,b.units[target],f,n.hit.rear,{wait:true}).point.b:
          weapon({...s,axis:s.axis-(s.adjust??0)},u,t,f).blade.b
        const actual=observer.at(t,id)
        if(!actual.world)continue
        rows.push({...base,t,actual,proxy,raw,adjust:s?.adjust,point:n.hit?.point,err:mm(actual.world,proxy),before:mm(actual.world,raw)})
      }else if(['cancel','flinch','rear'].includes(n.code)){
        const actual=observer.at(tick,id)
        assert.notEqual(actual.kind,'飞箭')
        rows.push({...base,t:tick,stage:'cancel',actual,side:n.yaw})
      }
    }
    observer.dispose()
  }
}
const stats=a=>{
  const x=a.filter(Number.isFinite).sort((a,b)=>a-b)
  if(!x.length)return {n:0}
  return {n:x.length,rms:quant(Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length),100),p50:x[Math.floor(x.length*.5)],p95:x[Math.floor(x.length*.95)],max:x.at(-1)}
}
const statsBy={}
for(const r of rows){
  const k=r.variant+'/'+(r.stage??r.mode)
  ;(statsBy[k]??=[]).push(r)
}
const results=Object.fromEntries(Object.entries(statsBy).map(([k,v])=>[k,{err:stats(v.map(r=>r.err)),before:stats(v.map(r=>r.before)),n:v.length}]))
save('poses.json',{build:meta.build,bake:meta.bake,keys,runs,rows,results})
console.log(rows.length,results)
