import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const root=resolve(process.argv[2]??'.work/combat-final-rig-1797681751192')
const load=f=>import(pathToFileURL(join(root,f)))
const {meta,sha,hash}=await load('combat-lab/trial/identity.mjs')
const {trials}=await load('combat-lab/trial/cases.js')
const {tools}=await load('combat-lab/flight/bake.mjs')
const {track,run}=await tools(root)
assert(['c6153ac904ec6ce920d90e3477bd5ea0cc7aa667f7525d5665f6286dcf17d011',
  '8ab7bfdaa03f12aa63ff6de102605d2aafeed6a60548222f519cb33e16d55ecb'].includes(meta.base.build))
const data={arms:{},bows:[],guards:{},seat:{}},history=[]
const mm=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]))
function use(key,id,fn,edit){
  const input=structuredClone(trials[key].input)
  edit?.(input)
  const r=run(input,'H'),pose=track(r)
  const rows=[]
  const at=(t,clip)=>{
    const p=pose.at(t,id,clip)
    rows.push(p)
    return p
  }
  try{fn(at,r);history.push({key,id,input,rows,simulation:hash(r.report)})}finally{pose.dispose()}
}
// Force the visual action number only in a separate observer. Keep the
// current clock, mounting transform and all animated joints intact.
for(let k=1;k<=9;k++){
  use(k<=6?'front':'farPike',0,(at,r)=>{
    const W=r.notes.find(n=>n.code==='start').end
    const frames=Array.from({length:97},(_,i)=>at(W-3+i/16,k))
    const keys=[]
    for(let i=0;i<frames.length;i+=2){
      const p=frames[i]
      assert(p.clip.startsWith('Act_0'+k),p.clip+' '+k+' '+p.t)
      const sample={base:p.grip,mid:p.mid,tip:p.tip,edge:p.edge,disc:p.disc}
      if(k<=5){
        const mid=frames[i+1],z=frames[i+2]
        assert(p.edge&&p.disc&&Math.abs(mm(p.tip,p.grip)-Math.hypot(.933,.152))<.001)
        const residual=field=>mm(mid[field],p[field].map((x,j)=>(x+z[field][j])/2))
        sample.error=z?[residual('grip'),residual('tip')]:[0,0]
      }
      if(k===6)assert(p.disc)
      if(k>6)assert(Math.abs(mm(p.tip,p.grip)-2.361)<.001)
      keys.push(sample)
    }
    data.arms[k]=keys
  })
}
for(const [mode,key,id,t] of [['guard','front',2,6],['move','ranks',1,8]]){
  use(key,id,(at,r)=>{
    assert(!r.tape.events.some(e=>e[3]===id&&e[4]&&e[0]<=t))
    const p=at(t)
    data.guards[mode]=p.disc
    assert(p.disc)
  })
}
for(const [key,count] of [['bow',2],['rider',3],['rideLeft',3],['rideRight',3]]){
  for(let i=0;i<count;i++)use(key,i,(at,r)=>{
    const n=r.notes.find(n=>n.id===i&&n.code==='release')
    assert(n,key)
    const p=at(n.tick),u=r.tape.seek(n.tick).units[i]
    assert.equal(p.kind,'飞箭')
    const yaw=(u.look??u.a)-u.a,c=Math.cos(yaw),s=Math.sin(yaw)
    const [x,h,z]=p.tip
    data.bows.push({k:u.k,index:(u.idx+Math.floor(u.animEnd/(u.k===2?58:56)))%(u.k===2?2:3),
      clip:p.clip,yaw:n.yaw,speed:n.pace,aim:[x*c+z*s,h,z*c-x*s]})
  },input=>{
    input.red=[...Array.from({length:i},(_,j)=>[0,-20,15+3*j,0,{ready:999}]),input.red.at(-1)]
    input.ticks=33
  })
}
// Compare existing lance contact poses. A raw mount transform must never be
// extended twice. Keep the measured templates in the flight package.
for(const [k,t] of [['charge',74],['opposed',55],['pell',7],['rideThrough',105]]){
  use(k,0,(at,r)=>{
    data.seat[k]=Array.from({length:13},(_,i)=>{
      const p=at(t-3+i/4)
      return [p.grip,p.tip]
    })
  })
}
const save=resolve('.experiments','closing-bake-'+Date.now())
mkdirSync(save)
const reference={rig:meta.build,source:meta.base.build,engine:meta.base.engine,node:process.version,
  script:sha(readFileSync(import.meta.filename)),keys:hash(data),data,history}
writeFileSync(join(save,'tracks.json'),JSON.stringify(reference),{flag:'wx'})
console.log(save)
console.log(reference.keys,history.length,history.reduce((a,r)=>a+r.rows.length,0))
