import {load,out,hash,previous,setup} from './where.mjs'
import assert from 'node:assert/strict'
const {step,report}=await load('sim.js')
const {metrics}=await load('combat-lab/balance/stats.js')
const {follow}=await load('combat-lab/converge/audit.js')
const {impact,fronts}=await load('conditions.js')
const {dist}=await load('combat-lab/flight/space.js')
export function single(input,key){
  const b=setup(input,key),initial=structuredClone(b),f=follow(),notes=[],actions={},hits=[],charges=[],react=[]
  const pikes=b.units.filter(u=>u.k===1)
  while(!b.result&&b.tick<input.ticks){
    f.before(b);step(b);f.after(b)
    for(const n of b.notes){
      const u=b.units[n.id],v=b.units[n.target]
      notes.push(n)
      if(n.balance){
        if(n.code==='exchange'||n.code==='recover'){
          const h=b.notes.find(q=>q.id===n.id&&!q.balance&&q.hit)
          if(!h)throw Error(JSON.stringify(n))
          const k=[u.k,h.code,h.hit.initial?'initial':h.hit.edge?.type??'other'].join('/')
          actions[k]=(actions[k]??0)+1
        }else if(['watch','braceStep','support','feint'].includes(n.code))react.push(n)
      }else if(n.code==='wall')hits.push({n,kind:v.k,order:u.cmd.mode,charge:b.notes.some(a=>a.id===v.id&&a.mode==='charge'&&a.code==='denied')})
      if(n.mode!=='charge')continue
      if(n.code==='prepare'){
        const c={id:u.id,mark:v.id,k:v.k,t:b.tick,pre:n.start,p:[]}
        for(const w of pikes){
          const d=dist(w,u)
          if(!w.hp||w.team===u.team||d>8)continue
          const x=w.x-u.x,z=w.z-u.z,co=u.sign*Math.cos(u.a),si=u.sign*Math.sin(u.a)
          c.p.push({id:w.id,d:+d.toFixed(1),side:+(x*si-z*co).toFixed(1),along:+(x*co+z*si).toFixed(1),
            order:w.cmd.mode,transit:!!w.cmd.transit,stable:w.setTicks??0,watch:w.watch?.id===u.id,
            front:fronts(w,u),ready:w.ready-b.tick,wind:w.wind,impact:+impact(u,w).toFixed(1),braced:w.braced})
        }
        charges.push(c)
      }else if(n.code!=='align'){
        const c=charges.findLast(c=>c.id===n.id&&c.pre===n.start)
        if(c){c.out=n.code;c.until=b.tick;c.part=n.hit?.part}
      }
    }
  }
  const end=report(b)
  return {hash:hash(end),notes:hash(notes),extra:f.finish(notes,b.events,b),stats:metrics(initial,end,b.events,notes),actions,hits,charges,react}
}
if(import.meta.main){
  const [mode,...keys]=process.argv.slice(3)
  const save=out('scan'+mode+keys.join('')),rows=[]
  for(const row of previous(mode).rows){
    if(row.held!==0)continue
    const branches={}
    for(const key of keys){
      const a=branches[key]=single(row.input,key)
      if(key==='K')for(const n of ['hash','notes'])assert.equal(a[n],row.branches.K[n],row.id)
    }
    rows.push({id:row.id,input:row.input,branches})
  }
  save('scan.json',{mode,keys,rows})
  console.log(rows.length)
}
