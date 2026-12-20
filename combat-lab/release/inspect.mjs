import {load,setup,hash,out,previous} from './where.mjs'
import assert from 'node:assert/strict'
const {step,report}=await load('sim.js')
const {impact,fronts}=await load('conditions.js')
const {hedge}=await load('combat-lab/flight/close.js')
const {silhouette,collision}=await load('combat-lab/flight/space.js')
const {closest}=await load('combat-lab/infantry/geometry.js')
const {follow}=await load('combat-lab/converge/audit.js')
const {metrics}=await load('combat-lab/balance/stats.js')
const mode=process.argv[3],v=process.argv[4]||'J',save=out('scan'+mode+v)
const all=previous(mode).rows
const rows=[]
const count=(a,k)=>a[k]=(a[k]||0)+1
for(const {id,input,branches,held} of all){
  if(held!==0&&branches.J.stats.reason!=='timeout')continue
  const b=setup(input,v),initial=structuredClone(b),followUp=follow(),notes=[]
  const wall={},track=new Map(),stops={},blocks={},sides={},lords=[],markers=[]
  while(!b.result&&b.tick<2400){
    followUp.before(b);step(b);followUp.after(b)
    if(b.tick%300===0)lords.push([b.tick,...b.units.filter(u=>u.k===5).map(u=>[u.hp,u.mounted,Math.round(u.x),Math.round(u.z),u.cmd?.mode,b.units.filter(a=>a.hp&&a.team!==u.team&&Math.hypot(u.x-a.x,u.z-a.z)<3).length])])
    for(const u of b.units){
      if(u.k!==1||!u.hp)continue
      for(const w of b.units){
        if(w.team===u.team||!w.hp||!w.mounted)continue
        const dx=w.x-u.x,dz=w.z-u.z,idx=u.id*1000+w.id
        if(dx*dx+dz*dz>25){track.delete(idx);continue}
        if(!fronts(u,w)||impact(w,u)<3.5){
          const prior=track.get(idx)
          if(prior&&!prior.stop)prior.stop={t:b.tick,speed:impact(w,u),d:Math.hypot(dx,dz)}
          continue
        }
        if(!track.has(idx)){
          const m={tick:b.tick,u:u.id,v:w.id,kind:w.k,cmd:u.cmd?.mode,stable:u.setTicks,moving:Math.hypot(u.vx,u.vz)>1.15,first:true}
          markers.push(m);track.set(idx,m)
        }
        const m=track.get(idx)
        if(u.setTicks>=6&&!u.cmd?.transit&&u.cmd?.mode!=='move'&&(u.wind?u.aim===w.id:b.tick>=u.ready)){
          m.ready=true
          const a=hedge(u,w,0,false,b.trial.field),z=hedge(u,w,1,false,b.trial.field)
          const g=Math.min(...silhouette(w,1).parts.filter(r=>r.part==='mount'||r.part==='neck').map(r=>closest(z.point.a,z.point.b,r.a,r.b).gap-r.r-z.point.r))
          if((m.near?.gap??9)>g)m.near={gap:g,t:b.tick,d:Math.hypot(dx,dz),speed:impact(w,u),yaw:u.cover?.yaw,lock:u.watch,ally:u.braced}
          if(collision(a.point,z.point,w,silhouette(w,0),silhouette(w,1),b.tick,0,1,a.root))m.touch=true
        }
      }
    }
    for(const n of b.notes){
      notes.push(n)
      const u=b.units[n.id],z=b.units[n.target]
      if(n.code==='wall')count(wall,'hit')
      if(n.code==='ally'||n.code==='screen'){
        const w=b.units[n.hit.who]
        const dx=z.x-u.x,dz=z.z-u.z,r=Math.hypot(dx,dz)||1
        const along=((w.x-u.x)*dx+(w.z-u.z)*dz)/r
        const lat=Math.abs((w.x-u.x)*dz-(w.z-u.z)*dx)/r
        count(blocks,[u.k,n.mode,n.code,n.hit.part,n.hit.outer,n.hit.initial||n.hit.t===n.end-3?'start':'travel'].join('-'))
        count(sides,[u.k,w.k,n.code,along<.1?'behind':lat<.5?'file':'side'].join('-'))
      }
      if(u.k===5)count(stops,n.mode+'-'+n.code)
    }
  }
  for(const m of markers)count(wall,[m.cmd,m.moving?'run':m.stable>=6?'stable':'other',m.ready?m.touch?'touch':'off':'busy'].join('-'))
  const end=report(b),extra=followUp.finish(notes,b.events,b),stats=metrics(initial,end,b.events,notes)
  if(v==='J'){assert.equal(hash(end),branches.J.hash);assert.equal(hash(notes),branches.J.notes)}
  rows.push({id,stats,wall,extra,blocks,sides,stops,lords,markers,hash:hash(end),notes:hash(notes)})
}
save('scan.json',{mode,v,rows})
console.log(rows.length)
