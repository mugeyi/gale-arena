import assert from 'node:assert/strict'
import {isDeepStrictEqual as same} from 'node:util'
import {jsonHash} from './identity.mjs'

const one=(db,unit)=>db.query('member',{unit}).members[0]
const legacy=c=>{
  if(!c) return null
  const {group,column,quota,candidates,rankReturn,ox,oz,...fields}=c
  return fields
}
const point=f=>[f.now.x,f.now.z]
const plain=x=>JSON.stringify(x)
export function contrast(a,b){
  const through=Math.min(a.audit.through,b.audit.through)
  const first={},compared={}
  function note(k,t,id,x,y,history=false){
    compared[k]=(compared[k]??0)+1
    if(first[k]?.tick<=t) return
    if(history?plain(x)!==plain(y):!same(x,y)) first[k]={tick:t,id,a:x,b:y}
  }
  const aa=a.query('match'),bb=b.query('match')
  const rows=[aa,bb].map(r=>Map.groupBy(r.events,e=>e.tick))
  for(let t=1;t<=through;t++) {
    const [x,y]=rows.map(m=>(m.get(t)??[]).map(e=>e.raw))
    note('event',t,null,x,y,true)
  }
  for(const {id,k} of aa.info.roster){
    const x=one(a,id), y=one(b,id),role=k===5?'lord':'ordinary'
    const end=Math.min(x.frames.length,y.frames.length,through+1)
    for(let t=0;t<end;t++){
      const l=x.frames[t],r=y.frames[t]
      assert(l.tick===t && r.tick===t)
      note(role+'Position',t,id,point(l),point(r),true)
      note(role+'Motion',t,id,[...point(l),l.now.a,l.now.vx,l.now.vz],[...point(r),r.now.a,r.now.vx,r.now.vz])
      if(t>0) note(role+'ExecutedControl',t,id,l.control,r.control)
      if(t%10===1){
        const j=(t-1)/10
        note(role+'Raw',t,id,l.command,r.command)
        note(role+'Legacy',t,id,legacy(l.command),legacy(r.command),true)
        note(role+'IssuedControl',t,id,x.segments[j].control,y.segments[j].control)
      }
    }
  }
  return {through,first,compared,results:[a.audit.result,b.audit.result]}
}

// Mirror comparison uses the simulator's numeric equality (including +/-0).
// Only simultaneous events use multisets. Other arrays retain per-side order.
function equal(a,b,where){
  if(a===b) return
  if(a&&b&&typeof a==='object'&&typeof b==='object'){
    assert.equal(Array.isArray(a),Array.isArray(b),where)
    assert.equal(Object.keys(a).length,Object.keys(b).length,where)
    for(const k of Object.keys(a)){
      assert(Object.hasOwn(b,k),where+' missing '+k)
      equal(a[k],b[k],where+'/'+k)
    }
    return
  }
  assert.fail(where+' '+a+' != '+b)
}
export function mirrored(a,b){
  const x=a.query('match'), y=b.query('match')
  const roster=x.info.roster, opposite=y.info.roster
  const map=roster.map(u=>opposite.find(v=>v.team!==u.team&&v.idx===u.idx).id)
  const flip=id=>id<0?id:map[id]
  const point=(c)=>({...c,x:-c.x,z:-c.z})
  const command=c=>!c?c:{...point(c),...('id' in c?{id:flip(c.id)}:{}),target:flip(c.target)}
  const horse=m=>{
    if(m.quality) return m
    const owner=flip(m.owner)
    return {...m,owner,id:opposite[owner].mount,team:1-m.team,
      ...(m.exit?{x:-m.x,z:-m.z,gesture:{...m.gesture,aim:flip(m.gesture.aim)}}:{})}
  }
  const totals={frames:0,orders:0,horseFrames:0,events:0,columns:0,flights:0,edges:0}
  const transform=([t,k,i,...tail])=>{
    if(k==='end') return [t,k,i<0?i:1-i,...tail]
    if(Number.isInteger(tail[0])) tail[0]=flip(tail[0])
    return [t,k,flip(i),...tail]
  }
  const counts=new Map()
  for(const e of x.events){
    const k=plain(transform(e.raw))
    counts.set(k,(counts.get(k)??0)+1)
  }
  for(const e of y.events){
    const k=plain(e.raw)
    assert(counts.get(k)>0,'event '+k)
    counts.set(k,counts.get(k)-1)
    totals.events++
  }
  assert([...counts.values()].every(n=>n===0))
  const other=new Map(y.flights.map(p=>[p.key,p]))
  for(const p of x.flights){
    const id=flip(p.arrow.id),v=other.get(id+'/'+p.arrow.start)
    equal({...point(p.arrow),id,sx:-p.arrow.sx,sz:-p.arrow.sz},v.arrow,p.key)
    equal(flip(p.release),v.release,p.key)
    if(p.resolution.victim!==undefined) equal(flip(p.resolution.victim),v.resolution.victim,p.key)
    else equal(p.resolution.quality,v.resolution.quality,p.key)
    totals.flights++
  }
  assert.equal(y.flights.length,totals.flights)
  const slots=new Set()
  for(const u of roster){
    const v=opposite[flip(u.id)], l=one(a,u.id), r=one(b,v.id)
    equal([u.idx,u.k,u.j,1-u.team],[v.idx,v.k,v.j,v.team],'identity')
    assert.equal(l.frames.length,r.frames.length)
    assert.equal(l.segments.length,r.segments.length)
    for(const [i,s] of l.segments.entries()){
      const z=r.segments[i], tag=u.id+'@'+s.decision
      for(const k of ['from','to','column','rule','exit','clear','changes','limits','memory']) equal(s[k],z[k],tag+k)
      for(const k of ['old','issued','first','control']) equal(command(s[k]),z[k],tag+k)
      if(s.column!==null) slots.add(u.team+'/'+s.column)
      totals.orders++
    }
    for(const [i,f] of l.frames.entries()){
      const z=r.frames[i],tag=u.id+'@'+i
      equal({...point(f.now),vx:-f.now.vx,vz:-f.now.vz},z.now,tag+'/motion')
      equal({...f.state,aim:flip(f.state.aim)},z.state,tag+'/state')
      equal(command(f.command),z.command,tag+'/cmd')
      equal(command(f.control),z.control,tag+'/control')
      equal(horse(f.horse),z.horse,tag+'/horse')
      if(!f.horse.quality) totals.horseFrames++
      totals.frames++
    }
  }
  for(const k of slots){
    const [team,column]=k.split('/').map(Number)
    const left=a.query('column',{team,column}).columns
    const right=b.query('column',{team:1-team,column}).columns
    assert.equal(left.length,right.length)
    for(const [j,g] of left.entries()){
      const v=right[j]
      equal(g.tick,v.tick,k)
      equal({...point(g.direct),cx:-g.direct.cx,cz:-g.direct.cz,team:1-team,ids:g.direct.ids.map(flip)},v.direct,k)
      if(g.prior.ids) equal({...g.prior,team:1-team,ids:g.prior.ids.map(flip)},v.prior,k+' previous')
      else equal(g.prior,v.prior,k)
      for(const edge of g.incoming){
        const [t,,c]=edge.from.split('/')
        const mapped=v.incoming.find(e=>e.from===t+'/'+(1-team)+'/'+c)
        equal(edge.common.map(flip),mapped.common,k)
        totals.edges++
      }
      assert.equal(g.incoming.length,v.incoming.length)
      totals.columns++
    }
  }
  return {official:true,totals,map,orderedEventHashes:[x,y].map(v=>jsonHash(v.events.map(e=>e.raw)))}
}
