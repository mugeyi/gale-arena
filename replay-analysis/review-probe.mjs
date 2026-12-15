// Feed as an ESM stdin script at the repository root, also usable with the original guard.
import { readFileSync } from 'node:fs'
import { openObject } from './replay-analysis/index.js'

const read = path => JSON.parse(readFileSync(path, 'utf8'))
const oo = read('m43-round1/main/late-3-9-4-OO.json')
const dd = read('m43-round1/main/late-3-9-4-DD.json')
const gp = read('m43-round3/trace/A-GP-73024193-P1-v10.json')
async function probe(original, mutate) {
  const f = structuredClone(original)
  const change = mutate(f)
  try {
    await openObject(f)
    return { change, accepted:true }
  } catch (e) {
    if (!e.detail) throw e
    return { change, accepted:false, error:e.detail }
  }
}
const ddDeath = await probe(dd,f=>{
  const i=f.events.findIndex(([t,k,id])=>t===2214 && k==='death' && id===80)
  f.events[i][0]=f.units[80].dead=2215
  return {event:i,unit:80,death:[2214,2215]}
})
const ooHorse = await probe(oo,f=>{
  const i=f.events.findIndex(([t,k,,v])=>t===327 && k==='cut-mount' && v===46)
  f.events[i][0]=326
  return {event:i,mount:10,damageTick:[327,326]}
})
const feedback=await probe(gp,f=>{
  const g=f.decisions[26].groups.find(g=>g.id===3 && !g.team)
  g.blocked=1
  return {tick:260,team:0,column:3,blocked:[0,1]}
})
// Synthetic open save. No actions or state transitions generated.
const mid=await openObject({
  version:10,ruleset:63,slopes:false,movementVersion:1,tick:0,seed:0,plans:oo.plans,
  counts:[[0,0,0,0,0],[0,0,0,0,0]],memory:[Array(16).fill(0),Array(16).fill(0)],
  units:[0,1].map(id=>({id,idx:0,k:5,j:0,team:id,cmd:null,x:0,z:0,mounted:true,
    hp:146,capacity:146,mount:id,dead:0,fall:0,up:0})),
  mounts:[0,1].map(id=>({id,owner:id,team:id,hp:66,capacity:66,dead:0,loose:0})),
  events:[],arrows:[],decisions:[],result:null
})
const db=await openObject(oo)
function windowView(db,view,q){
  const {coverage,identity,context,saved,dealt,received,hits,exitEvidence}=db.query(view,q)
  return {view,q,coverage,identity,context,savedTick:saved?.tick,dealt,received,hits,exitEvidence}
}
console.log(JSON.stringify({
  version:db.query().analyzer,ddDeath,ooHorse,feedback,
  syntheticOpen:windowView(mid,'unit',{unit:0,from:1,to:2}),
  afterEnd:windowView(db,'events',{from:2077,to:2080}),
  partial:windowView(db,'events',{from:2076,to:2078,type:'fire'}),
  historical:windowView(db,'unit',{unit:46,from:327,to:327})
},null,2))
