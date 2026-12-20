import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {root,load,meta,out,run,trials,hash,runner,sha} from './where.mjs'
const save=out('motion')
const {tools}=await load('combat-lab/flight/bake.mjs'),{track}=await tools(root)
const {arrowAt,weapon}=await load('combat-lab/flight/space.js')
const {frame,basis}=await load('combat-lab/fit/shape.js')
const {pose}=await load('combat-lab/fit/edge.js')
const {local}=await load('combat-lab/trial/sweep.js')
const {sample}=await load('combat-lab/converge/paths.js')
const bytes=readFileSync(join(process.argv[3],'observations.json'))
assert.equal(sha(bytes),meta.observations)
const ref=JSON.parse(bytes)
const {route}=await load('combat-lab/joint/contact.js')
const mm=(x,y)=>Math.round(1e4*Math.hypot(...x.map((v,i)=>v-y[i])))/10
const rows=[],samples=[],checks=[]
function summary(v){
  const a=v.slice().sort((a,b)=>a-b)
  return {n:a.length,mean:+(a.reduce((x,y)=>x+y,0)/a.length).toFixed(1),median:a[Math.floor(a.length*.5)],max:a.at(-1)}
}
// Validate withheld positions against the full-rate observation, before
// any trial-specific yaw or longitudinal change in grip.
for(const r of ref.records.filter(r=>ref.keys[r.key])){
  const errors=[],lengths=[]
  for(let i=1;i<r.frames.length;i+=2){
    const p=r.frames[i]
    const [g,t,e]=route(r.key,p.t-r.W)
    errors.push(mm(t,p.tip))
    if(e){
      const d=mm(p.grip,p.tip)
      lengths.push(d)
      assert(Math.abs(d-945.3)<.6)
    }
  }
  const peak=Math.max(...r.frames.slice(1).map((p,i)=>mm(p.tip,r.frames[i].tip)))
  const excluded=r.key==='ranger1Horse'
  if(!excluded)assert(peak<320,r.key)
  checks.push({key:r.key,clip:r.frames[80].clip,excluded,peak,interpolation:summary(errors),lengths})
}
const cases=[
  ['bash10',5],['thrust10',2],['runWall10',1],['front',0],['duel',0],['trading',0],['trading',2],['short',0],['farPike',0],['closePike',0],
  ['loftLine',1],['archGap',1],['shortAlly',1],['lowVolley',2],['slantBow',0],['stopBow',0],
  ['bowMove',0],['bowMove2',1],['bow',0],['rider',0],['rideLeft',0],['rideRight',0],['kite',0],
  ['drawHit',0],['pinch',0],['lastHit',0],['softHit',0],['earlyHeavy',3],['lateHeavy',3],['bothHeavy',3],
  ['braceCav',5],['lineCav',0],['battle',8],['allFive',9],['packed',4],['shiftRow',4],['lane',4],
  ['point',0],['horseFront',0],['opposed',0],['horseSide',0],['charge',0],['rideThrough',0],['checked',0]]
for(const [key,c] of Object.entries(trials))if(c.group==='第九轮联合验收')cases.push([key,key.endsWith('Line')?1:0])
for(const r of ref.records.filter(r=>ref.keys[r.key]))cases.push([r.key,r.ordinal,r.input])
for(const [key,id,source] of cases)for(const v of ['J','K']){
  const r=run(source??trials[key].input,v),rig=track(r)
  const notes=r.notes.filter(n=>n.id===id)
  const mark=notes.find(n=>n.balance&&n.code==='break')
  const shot=notes.find(n=>n.code==='release')
  const impact=notes.find(n=>n.hit?.t>0&&!n.balance)
  const t=mark?.tick??shot?.tick??impact?.hit.t??notes[0]?.tick??10
  const times=new Set([-1,-.25,0,.25,.5,.75,1,2,4].map(d=>t+d))
  if(shot){
    const end=notes.find(n=>n.start===shot.start&&n.hit)?.hit.t??shot.arrow.end
    for(const u of [(t+end)/2,end-.002,end+.002])times.add(u)
  }
  const frames=[]
  for(const tick of [...times].filter(x=>x>0&&x<r.last).sort((a,z)=>a-z)){
    const p=rig.at(tick,id),s=r.tape.seek(Math.ceil(tick)).units[id]
    const arrow=shot&&p.kind==='飞箭'&&tick>=shot.tick?arrowAt(shot.arrow,tick):null
    if(mark&&mark.mode==='shoot'&&tick>=mark.tick)assert.notEqual(p.kind,'飞箭')
    const tipError=arrow?mm(arrow,p.world):null
    if(tipError!=null&&tick===shot.tick)samples.push({key,v,id,mode:'release',t:tick,error:tipError,clip:p.clip})
    frames.push({...p,wind:s.wind,ready:s.ready,animEnd:s.animEnd,tipError})
  }
  // First positive contact in the replay. Use the recorded simulation step
  // even at a left endpoint, where the actor may still show the prior pose.
  if(impact&&!shot&&!mark&&impact.mode!=='shoot'&&impact.code!=='wall'){
    const at=impact.hit.t,n=impact.tick,u=r.tape.seek(n).units[id],f=at-n+1
    if(f>=0&&f<=1){
      const p=rig.at(at,id)
      const active=impact.field?u.field:u.stroke
      if(active&&p.world&&active.start===impact.start){
        const press=active.clip===6
        const predicted=impact.field?weapon(active,u,at,f).blade.b:frame(u,[],n,f).path[press?0:2]
        const actual=press&&p.disc?basis(p.root[0],p.root[2],p.axis,u.sign).world(p.disc[0]):p.world
        samples.push({key,v,id,path:active.key,zone:impact.hit.zone??impact.hit.part,mode:active.mode,t:at,clip:p.clip,grip:active.grip,yaw:active.yaw,
          axis:active.axis,actual,predicted,error:mm(actual,predicted),code:impact.code})
      }
    }
  }
  rows.push({key,v,id,t,frames,notes:notes.slice(0,9),hash:hash(r.report)})
  rig.dispose()
}
const grouped={}
for(const mode of new Set(samples.map(s=>s.mode))){
  const by=v=>summary(samples.filter(s=>s.mode===mode&&s.v===v).map(s=>s.error))
  grouped[mode]={J:by('J'),K:by('K')}
}
save('poses.json',{build:meta.build,bake:meta.observations,runner,checks,samples,grouped,rows})
console.log(rows.length,rows.reduce((a,b)=>a+b.frames.length,0),samples.length)
