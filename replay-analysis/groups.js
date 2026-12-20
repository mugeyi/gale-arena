import {check,int,array,obj,unique,numeric,ratio,indexed,na,missing} from './facts.js'

const alive=(u,t)=>!u.dead||u.dead>t
const key=(team,column)=>team+'/'+column
const noNext=missing('notCollected','保存范围内没有下一拍')
const noOrder=missing('none','本拍生还但未出现在任何列')
const exited=missing('exited','已阵亡')

// An edge requires at least one common person. A reused slot alone is not an edge.
function link(old,next,units,t) {
  const live=old.members.filter(id=>alive(units[id],t))
  const retained=live.filter(id=>next?.members.includes(id))
  const joined=next?.members.filter(id=>!old.members.includes(id))??[]
  old.following={tick:t,survival:ratio(live.length,old.size),retention:ratio(retained.length,live.length),
    retained,died:old.members.filter(id=>!live.includes(id)),leftAlive:live.filter(id=>!retained.includes(id)),
    disappeared:!next}
  if(next) {
    const previous=old.direct, current=next.direct
    next.change={previous:old.instance,continued:retained.length>0,joined,
      retained,deltaSize:next.size-old.size, fresh:ratio(joined.length,next.size),
      ...(previous && current?{
        centerDelta:[current.cx-previous.cx,current.cz-previous.cz],
        flagsChanged:['mode','arrived','blocked','engaged','status'].filter(k=>previous[k]!==current[k])
      }:{})}
  }
}
function connect(previous,current,units,t,seen) {
  const from=new Map()
  for(const [slot,old] of previous) {
    link(old,current.get(slot),units,t)
    for(const id of old.members) from.set(id,old)
  }
  for(const [slot,item] of current) {
    if(!previous.has(slot)) item.change={previous:t===0?na:seen.has(slot)?'reappeared':'new',
      joined:t?item.members:na,fresh:t?ratio(item.size,item.size):na}
    seen.add(slot)
    const origins=new Map()
    for(const id of item.members) {
      const old=from.get(id)
      if(!old) continue
      if(!origins.has(old)) origins.set(old,[])
      origins.get(old).push(id)
    }
    for (const [old,common] of origins) {
      item.incoming.push({from:old.instance,common})
      old.outgoing.push({to:item.instance,common})
    }
    item.merged=item.incoming.length>1
  }
  for(const item of previous.values()) item.split=item.outgoing.length>1
}
export function history({units,decisions,tick,plans}) {
  check(array(decisions,Math.ceil(tick/10)),'/decisions','决策前缀长度不符')
  const columns=[],rules=[],members=units.map(()=>[]),seen=new Set(),seenRules=new Set()
  let prior=new Map(), formerRules=new Map()
  for(const [d,beat] of decisions.entries()){
    const tick=d*10, base='/decisions/'+d
    check(beat?.tick===tick && array(beat.groups),base)
    const slots=new Map(),tasks=new Map(),assigned=new Map()
    for(const [i,g] of beat.groups.entries()){
      const ref=base+'/groups/'+i
      check(obj(g)&&int(g.team,1)&&int(g.id,4095),ref)
      const {team,id:column,ids,mode,size,quota,candidates}=g
      check(g.detached===undefined || typeof g.detached==='boolean',ref+'/detached')
      const rule=g.rule??column, slot=key(team,column), job=key(team,rule)
      const stride=plans[team].rules.length>512?2048:plans[team].rules.length>128?512:plans[team].rules.length>32?128:32
      check(int(rule,plans[team].rules.length-1)&&column===rule+(g.detached===true?stride:0)&&!slots.has(slot),ref+'/id')
      check(['hold','attack','move','kite'].includes(mode)&&plans[team].rules[rule]?.mode===mode,ref+'/mode')
      check(int(size,50)&&size>0&&array(ids,size)&&unique(ids),ref+'/ids')
      for(const k of ['cx','cz','x','z','face','width','cohesion']) check(numeric(g[k]),ref+'/'+k)
      check(g.width>=0&&g.cohesion>=0&&g.cohesion<=1,ref+'/cohesion')
      for(const k of ['engaged','arrived','blocked']) check(int(g[k],1),ref+'/'+k)
      check(!g.blocked||(!g.arrived&&!g.engaged),ref+'/blocked','受阻与到位或接战互斥')
      const expected=g.engaged?'engaged':g.blocked?'blocked':
        g.arrived&&(mode==='move'||mode==='hold')?'arrived':'moving'
      check(g.status===expected,ref+'/status','反馈与模式不符，预期 '+expected)
      const limited=quota!==undefined||candidates!==undefined
      check(!limited || (int(quota,50)&&int(candidates,50)),ref+'/quota')
      const common={tick,firstPossible:tick+1,phase:'G',team,rule,mode,
        quota:quota??na,candidates:candidates??na,following:noNext,incoming:[],outgoing:[],split:noNext}
      const record={...common,ref,column,instance:tick+'/'+slot,detached:g.detached===true,
        size,direct:g,members:ids.slice().sort((a,b)=>a-b)}
      for(const id of ids){
        check(int(id,units.length-1)&&units[id].team===team&&alive(units[id],tick)&&!assigned.has(id),ref+'/ids')
        assigned.set(id,record)
      }
      slots.set(slot,record)
      columns.push(record)
      if(!tasks.has(job)) tasks.set(job,{...common,incoming:[],outgoing:[],instance:tick+'/rule/'+job,
        members:[],columns:[],size:0})
      const task=tasks.get(job)
      check(task.quota===record.quota&&task.candidates===record.candidates,ref+'/quota','分列共用名额不一致')
      task.columns.push(record.instance)
      task.members.push(...ids)
      task.size+=size
    }
    for(const task of tasks.values()){
      check(slots.has(key(task.team,task.rule)),base+'/groups','分列缺少主列')
      if(task.quota!==na) check(task.size===Math.min(task.quota,task.candidates),base+'/groups','规则名额与并集不符')
      task.members.sort((a,b)=>a-b)
      rules.push(task)
    }
    connect(prior,slots,units,tick,seen)
    connect(formerRules,tasks,units,tick,seenRules)
    for(const {id,team,dead} of units){
      const list=members[id], prev=list.at(-1)
      if(dead && dead<=tick && prev?.state==='exited') continue
      const row=assigned.get(id)
      const state=dead&&dead<=tick?'exited':row?'assigned':'unassigned'
      const change=!prev?'initial':state==='exited'?'died':!row?(prev.column===undefined?'unassigned':'left'):
        prev.column===undefined?'joined':prev.rule!==row.rule?'reassigned':prev.column!==row.column?'columnChanged':'retained'
      list.push({tick,team,id,phase:'G',state,change,previous:prev?.instance??na,
        instance:row?.instance??(state==='exited'?exited:noOrder),ref:row?.ref??base,
        ...(row?{column:row.column,rule:row.rule,mode:row.mode,firstPossible:tick+1}:{})})
    }
    prior=slots
    formerRules=tasks
  }
  const find=indexed(columns,['ref','column','rule','team','tick'])
  const byRule=indexed(rules,['rule','team','tick'])
  return {columns,rules,members,find,byRule}
}
