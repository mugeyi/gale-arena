import assert from 'node:assert/strict'
import {isDeepStrictEqual as same} from 'node:util'
import {observe} from '../../sim.js'
import {feedback} from '../../orders.js'
import {changing} from '../../cavalry.js'
import {down} from '../../mounts.js'
import {history} from '../groups.js'
import {eventIndex} from '../events.js'
import {missing} from '../facts.js'

const fields='mode target x z face pace ignore range leash'.split(' ')
const known=new Set([...fields,...'id group column ox oz candidates quota rankReturn transit kitPolicy'.split(' ')])
export const transit=c=>!c?'noOrder':Object.hasOwn(c,'transit')?c.transit:'absent'
export function control(c){
  if(!c) return null
  for(const k of Object.keys(c)) assert(known.has(k),'unsupported command key '+k)
  for(const k of fields) assert(Object.hasOwn(c,k),'missing control '+k)
  const out=Object.fromEntries(fields.map(k=>[k,c[k]]))
  return {...out,transit:!!c.transit,kitPolicy:c.kitPolicy??'auto'}
}
const col=c=>c?.column??c?.group
const slot=(team,c)=>team+'/'+col(c)
export function changes(old,next){
  const tags=[]
  if(!next) tags.push(old?'cancelled':'unassigned')
  else if(!old) tags.push('assigned')
  else {
    if(old.group!==next.group) tags.push('reassigned')
    if(col(old)!==col(next)) tags.push('columnChanged')
    if(old.target!==next.target) tags.push('targetChanged')
    if(old.mode!==next.mode) tags.push('modeChanged')
    if(!same(old,next)) tags.push('rawChanged')
    tags.push(same(control(old),control(next))?'equivalent':'controlChanged')
  }
  return tags
}
const pick=(obj,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(obj,k)).map(k=>[k,obj[k]]))
const poseKeys='x z a vx vz speed wanted path run level straight forward look'.split(' ')
const statusKeys=('hp dead braced contact jam kit pending change defer wind ready aim animEnd pre charge approach hit shots '+
  'mounted buckler fall up stand pressure pinned turnBack').split(' ')

function append(list,t,value){
  const prev=list.at(-1)
  if(prev && prev.to===t-1 && same(prev.value,value)) prev.to=t
  else list.push({from:t,to:t,value})
}
export function at(list,t){
  let l=0,r=list.length
  while(l<r){
    const i=(l+r)>>1
    if(list[i].to<t) l=i+1
    else r=i
  }
  return list[l]?.from<=t?list[l]:null
}

function recordPose(track,u,t){
  const values=poseKeys.map(k=>u[k])
  const last=track.motion.at(-1)
  if(last && values.every((v,i)=>Object.is(v,last.value[i]))) last.to=t
  else track.motion.push({from:t,to:t,value:values})
  const status=pick(u,statusKeys)
  if(status.change) status.change=structuredClone(status.change)
  status.switching=changing(u)
  status.down=down(u)
  append(track.status,t,status)
}
export function pose(track,t){
  const v=at(track.motion,t)?.value
  return v?Object.fromEntries(poseKeys.flatMap((k,i)=>v[i]===undefined?[]:[[k,v[i]]])):null
}
const restrictions=(u,t)=>{
  const flags=[]
  if(!u.cmd) flags.push('noOrder')
  if(u.cmd?.mode==='move') flags.push('move')
  if(u.cmd?.transit) flags.push('transit')
  if(down(u)) flags.push('down')
  if(changing(u)) flags.push('switching')
  if(u.ready>t) flags.push('cooldown')
  if(u.wind) flags.push('wind')
  if(u.jam) flags.push('jam')
  if(u.dead) flags.push('exit')
  return flags
}

// Called only on the pre-decision state, using the same public projection as orders().
function beforeBeat(b,live){
  const previous={}, old=new Map()
  for(const team of [0,1]){
    const [own]=observe(live,team,b.tight,b.tick,b.mounts)
    for(const [,members] of Map.groupBy(own.filter(u=>u.cmd),u=>col(u.cmd))){
      const key=slot(team,members[0].cmd)
      previous[key]={team,column:col(members[0].cmd),ids:members.map(u=>u.id),feedback:feedback(members)}
    }
  }
  for(const u of live) old.set(u.id,u.cmd?{...u.cmd}:null)
  return {tick:b.tick,old,previous,before:structuredClone(b.memory)}
}

function dispatch(b,u,beat,g){
  const t=b.tick, prior=beat.old.get(u.id), first=u.cmd?{...u.cmd}:null
  assert(beat.old.has(u.id) && t===beat.tick+1)
  assert.equal(!!first,!!g)
  const issued=first?{...first}:null
  if(issued){
    assert.equal(issued.id,u.id)
    assert.equal(col(issued),g.column)
    assert.equal(issued.group,g.rule)
    assert.equal(issued.mode,g.mode)
    if(Object.hasOwn(issued,'transit')){
      assert.equal(typeof issued.transit,'boolean')
      assert(issued.mode==='hold' && prior,'transit requires preceding command')
      issued.transit=true
    }
  }
  const key=prior?slot(u.team,prior):null
  if(key) assert(beat.previous[key].ids.includes(u.id))
  return {id:u.id,team:u.team,decision:beat.tick,from:t,to:t,ref:g?.ref??beat.ref,
    previousSlot:key,column:g?.column??null,rule:g?.rule??null,old:prior,
    issueEvidence:'conditional/P+X1',issued,first,control:control(issued),
    changes:changes(prior,issued),clear:null,exit:null,limits:[]}
}

export function arrival(possible,hits){
  return possible.length===1 && hits.length===1?
    {basis:'unique shooter+end',ref:hits[0].ref,victim:hits[0].victim,damage:hits[0].damage}:
    hits.length?{quality:'unknown',candidates:hits.map(e=>e.ref)}:
      missing('none','到期无对应伤害记录')
}

export function recorder(file){
  const groups=history(file), log=eventIndex(file)
  const tracks=file.units.map(({id,team,idx,k,j,mount})=>({
    identity:{id,team,idx,k,j,...(mount==null?{}:{mount})},motion:[],status:[],orders:[],starts:[]}))
  const horses=file.mounts.map(()=>[]), beats=[], flights=[], active=new Map()
  const counters={personSteps:0,commands:0,oldOrders:0,exits:0,clears:0,firstClears:0,
    issued:{absent:0,true:0,false:0,noOrder:0},endSteps:{absent:0,true:0,false:0,noOrder:0}}
  let beat,live,ne=0
  function mounts(b){
    for(const m of b.mounts) if(!m.exit||m.exit===b.tick) append(horses[m.id],b.tick,structuredClone(m))
  }
  function initial(b){
    assert.equal(b.tick,0)
    for(const u of b.units) recordPose(tracks[u.id],u,0)
    mounts(b)
  }
  function before(b){
    live=b.units.filter(u=>u.hp>0)
    beat=b.tick%10===0?beforeBeat(b,live):null
  }
  function after(b){
    const t=b.tick
    const assigned=new Map()
    if(beat){
      const d=beats.length
      assert.equal(b.decisions[d].tick,beat.tick)
      for(const g of b.decisions[d].groups){
        const item=groups.find({tick:beat.tick,team:g.team,column:g.id})[0]
        for(const id of g.ids) assigned.set(id,item)
      }
      beat.ref='/decisions/'+d
      const memory=beat.before.map((before,i)=>{
        const after=b.memory[i].slice()
        return {before,after,changed:before.flatMap((n,k)=>Object.is(n,after[k])?[]:[k])}
      })
      beats.push({tick:beat.tick,ref:beat.ref,previous:beat.previous,memory})
    }
    for(const u of live){
      const tr=tracks[u.id]
      counters.personSteps++
      if(beat){
        const row=dispatch(b,u,beat,assigned.get(u.id))
        tr.orders.push(row)
        counters.commands++
        counters.oldOrders+=+!!row.old
        counters.issued[transit(row.issued)]++
      }
      const cmd=tr.orders.at(-1)
      cmd.to=t
      counters.endSteps[transit(u.cmd)]++
      if(cmd.issued?.transit && !u.cmd.transit && !cmd.clear){
        assert.equal(transit(u.cmd),false)
        cmd.clear=t
        counters.clears++
        if(t===cmd.from) counters.firstClears++
      }
      assert.deepEqual(u.cmd,cmd.clear?{...cmd.issued,transit:false}:cmd.issued)
      if(u.dead){
        cmd.exit=t
        cmd.changes.push('exitAtEnd')
        counters.exits++
      }
      append(cmd.limits,t,restrictions(u,t))
      recordPose(tr,u,t)
      // A surviving wind with a fresh timer identifies a visible start. Never use aim alone.
      if(u.wind>0 && u.aim>=0 && u.pre>0 && u.animEnd-u.pre+1===t && u.wind===u.pre-1)
        tr.starts.push({tick:t,aim:u.aim,due:u.animEnd,ref:cmd.ref,source:'timer+wind/X'})
    }
    mounts(b)
    const delta=log.timeline.slice(ne,b.events.length)
    ne=b.events.length
    for(const a of b.arrows) if(a.start===t){
      const fire=delta.filter(e=>e.type==='fire' && e.actor===a.id)
      assert.equal(fire.length,1)
      const key=a.id+'/'+a.start
      assert(!active.has(key))
      const p={key,arrow:{...a},release:fire[0].designated,fire:fire[0].ref,
        resolution:missing('notCollected','在途，超出保存步')}
      flights.push(p)
      active.set(key,p)
    }
    for(const p of active.values()) if(p.arrow.end===t){
      const id=p.arrow.id
      const possible=flights.filter(v=>v.arrow.id===id&&v.arrow.end===t)
      const hits=delta.filter(e=>e.actor===id&&e.attack==='arrow')
      p.resolution=arrival(possible,hits)
      active.delete(p.key)
    }
  }
  return {initial,before,after,data:{tracks,horses,beats,flights,groups,log,counters}}
}
