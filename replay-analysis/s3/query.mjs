import assert from 'node:assert/strict'
import {at,pose,control,transit} from './history.mjs'
import {missing,na} from '../facts.js'

const execution=missing('notCollected','move 内临时 target/goal 未保留')
const noLink=missing('unknown','无唯一动作证据，不能判断取消或原因')
const roles=['guard','pike','bow','lance','rider','lord']
const overlap=(a,lo,hi)=>a.from<=hi && a.to>=lo
const inside=(t,lo,hi)=>t>=lo && t<=hi
function frame(data,tr,t){
  const {id,mount}=tr.identity
  const state=at(tr.status,t)?.value
  if(!state) return missing('exited','成员已退出')
  const now=pose(tr,t), prev=t?pose(tr,t-1):null
  const segment=at(tr.orders,t)
  const cmd=segment?.issued
  const current=segment?.clear && segment.clear<=t?{...cmd,transit:false}:cmd??null
  const target=cmd?pose(data.tracks[cmd.target],t):null
  const distance=cmd?Math.hypot(cmd.x-now.x,cmd.z-now.z):null
  const events=data.log.people[id].filter(e=>e.tick===t)
  const start=tr.starts.find(x=>x.tick===t)
  const releases=events.filter(e=>e.actor===id && (e.type==='fire'||e.damage&&e.attack!=='arrow'))
  const victims=events.filter(e=>e.actor===id && e.damage)
  const horse=mount===undefined?na:at(data.horses[mount],t)?.value??missing('exited','马已退出')
  return {tick:t,phase:t?'X':'initial',id,now,state,horse,
    net:prev?[now.x-prev.x,now.z-prev.z]:na,actual:Math.hypot(now.vx,now.vz),
    readyIn:Math.max(0,state.ready-t),command:current,control:control(current),
    transit:transit(current),cleared:segment?.clear===t,limits:segment?at(segment.limits,t).value:na,
    orderRef:segment?.ref??na,commandError:distance,within1_2:cmd?distance<1.2:na,
    targets:{
      rule:cmd?'/plans/'+tr.identity.team+'/rules/'+cmd.group:na,
      designated:cmd?{id:cmd.target,position:target?[target.x,target.z]:missing('exited','对象此前已退出')}:na,
      execution:t?execution:na,start:start??(t?noLink:na),
      releases:releases.map(e=>({ref:e.ref,id:e.designated??e.victim,
        basis:e.type==='fire'?'fire':'melee-hit',start:tr.starts.find(s=>s.due===t&&s.aim===(e.designated??e.victim))??noLink})),
      victims:victims.map(e=>({ref:e.ref,id:e.victim,damage:e.damage}))
    },eventRefs:events.map(e=>e.ref)}
}
function details(data,file,tr,row,lo,hi){
  const beat=data.beats[row.decision/10], {team}=tr.identity
  const rule=row.rule===null?null:file.plans[team].rules[row.rule]
  const from=Math.max(lo,row.from),to=Math.min(hi,row.to)
  const pre=at(tr.status,row.decision).value
  const targetRule=rule?{ref:'/plans/'+team+'/rules/'+row.rule,
    category:rule.target??'implicit nearest',customScore:Object.hasOwn(rule,'score')}:na
  return {...row,intervalScope:'whole saved segment; observed is the window intersection',
    selection:targetRule,observed:{from,to},memory:beat.memory[team],
    oldFeedback:beat.previous[row.previousSlot]??na,
    newGroup:rule?data.groups.find({ref:row.ref})[0].direct:na,
    context:{tick:row.decision,pose:pose(tr,row.decision),state:pre},
    net:[0,1].map(i=>{
      const k=i?'z':'x'
      return pose(tr,to)[k]-pose(tr,from-1)[k]
    }),events:data.log.people[row.id].filter(e=>inside(e.tick,from,to)).map(e=>e.ref)}
}
function activeFlights(data,lo,hi,unit){
  return data.flights.filter(p=>(unit===undefined||p.arrow.id===unit) && p.arrow.start<=hi && p.arrow.end>=lo)
    .map(p=>p.arrow.end<=hi?p:{...p,resolution:missing('notCollected','到达步在查询窗口之后')})
}

export function reader(file,data,identity,key){
  const cache=new Map()
  const reuse={hits:0,misses:0}
  const through=file.tick
  const info={key,identity,verified:true,through,result:file.result,roster:data.tracks.map(t=>t.identity),
    counts:data.counters,beats:data.beats.length,flights:data.flights.length,
    sources:{events:'S1 original order + S2 damage',columns:'S1 groups + S2 membership',
      motion:'S3 X (initial at 0)',memory:'S3 P/X1',issue:'S3 conditional, not sampled at I',
      limitations:'step-end flags only',flight:'S3 release to observed end, unique shooter/end only'},
    note:'内部研究。事件同窗不证明由本令造成。区间完整边界与相邻拍仅作上下文。'}
  function query(view='match',q={}){
    assert(['match','decisions','commands','member','column','actions'].includes(view))
    assert(q && typeof q==='object' && !Array.isArray(q))
    const allowed={match:[],decisions:[],commands:['unit','team','column'],member:['unit'],column:['column','team'],actions:['unit','team','column']}
    for(const k of Object.keys(q)){
      assert(['from','to','tick',...allowed[view]].includes(k),'unsupported filter '+k)
      assert(Number.isInteger(q[k])&&q[k]>=0&&q[k]<=({unit:file.units.length-1,team:1,column:63}[k]??2400))
    }
    if(view==='member') assert(q.unit!==undefined)
    if(view==='column') assert(q.column!==undefined&&q.team!==undefined)
    const lo=q.tick??q.from??0, hi=q.tick??q.to??Math.max(lo,through)
    assert(lo<=hi && lo>=(q.from??0) && hi<=(q.to??2400))
    const stop=Math.min(hi,through)
    const id=JSON.stringify([view,q])
    if(cache.has(id)){reuse.hits++;return structuredClone(cache.get(id))}
    reuse.misses++
    const range={requested:[lo,hi],observed:lo>stop?null:[lo,stop],
      extent:lo>stop?'outside':hi>stop?'partial':'full'}
    if(hi>stop) range.tail=missing(file.result?'exited':'notCollected','截至 '+through)
    const out={key,level:'S3',view,filters:{...q},coverage:range}
    if(view==='match') out.info=info
    if(lo<=stop){
      const selected=data.tracks.filter(({identity:u})=>
        (q.unit===undefined||u.id===q.unit)&&(q.team===undefined||u.team===q.team))
      const has=t=>inside(t,lo,stop)
      if(view==='match'){
        out.events=data.log.timeline.filter(e=>has(e.tick))
        out.decisionRefs=data.beats.filter(b=>has(b.tick)).map(b=>b.ref)
        out.flights=activeFlights(data,lo,stop)
      }
      if(view==='decisions') out.beats=data.beats.filter(b=>has(b.tick)).map(b=>({...b,
        groups:file.decisions[b.tick/10].groups,
        live:data.tracks.filter(tr=>at(tr.orders,b.tick+1)).map(tr=>({
          id:tr.identity.id,pose:pose(tr,b.tick),state:at(tr.status,b.tick).value,
          old:at(tr.orders,b.tick+1).old,issued:at(tr.orders,b.tick+1).issued}))}))
      if(view==='column'){
        out.columns=data.groups.find({...q,from:lo,to:stop}).map(g=>({...g,
          prior:data.beats[g.tick/10].previous[g.team+'/'+g.column]??na}))
      }
      if(view==='member'||view==='actions'||view==='commands'){
        out.members=[]
        for(const tr of selected){
          const {identity:u}=tr
          const include=r=>q.column===undefined||r?.column===q.column
          const orders=tr.orders.filter(r=>include(r)&&overlap(r,lo,stop))
          if(q.column!==undefined&&!orders.length) continue
          const part={identity:u,role:roles[u.k]}
          if(view!=='actions') part.segments=orders.map(r=>details(data,file,tr,r,lo,stop))
          if(view!=='commands'){
            part.frames=[]
            for(let t=lo;t<=stop&&t<=tr.status.at(-1).to;t++)
              if(include(at(tr.orders,t))) part.frames.push(frame(data,tr,t))
            if(!part.frames.length) part.unavailable=missing('exited','窗口前已退出')
          }
          if(view==='member'){
            part.events=data.log.people[u.id].filter(e=>has(e.tick))
            part.flights=activeFlights(data,lo,stop,u.id)
          }
          out.members.push(part)
        }
      }
    }
    // Only cache small projections. The key is scoped to this verified identity.
    if(hi-lo<=20 && (q.unit!==undefined||view==='column')){
      if(cache.size>=12) cache.delete(cache.keys().next().value)
      cache.set(id,out)
    }
    return structuredClone(out)
  }
  return {query,usage:()=>({...reuse,entries:cache.size})}
}

export function markdown(r){
  const lines=['# S3 · '+r.view,'',r.key+' · 内部复核 · '+r.coverage.extent,
    '请求 '+r.coverage.requested.join('–')+'，实际 '+(r.coverage.observed?.join('–')??'无覆盖'),
    '命令为条件还原，姿态为步末。位移含碰撞，事件同窗不表示因果。','']
  if(r.info) lines.push('保存步 '+r.info.through+' · '+(r.info.result?.reason??'中途保存'))
  for(const g of r.columns??[]) lines.push('- 拍 '+g.tick+' 列 '+g.column+' '+g.direct.status+' ['+g.direct.ids+'] '+g.ref)
  for(const b of r.beats??[]) lines.push('- 拍 '+b.tick+' 存活 '+b.live.length+' '+b.ref)
  for(const p of r.members??[]){
    lines.push('','## '+p.identity.id+' · '+p.role,'')
    if(p.unavailable) lines.push(p.unavailable.reason)
    for(const s of p.segments??[]) lines.push('- 拍 '+s.decision+' → '+s.from+'–'+s.to+
      ' 列 '+(s.column??'无')+' '+(s.issued?.mode??'未分配')+' 指定 '+(s.issued?.target??'—')+
      ' · '+s.changes.join('/')+' · '+s.ref)
    for(const f of p.frames??[]) lines.push('- 步 '+f.tick+' 坐标 '+[f.now.x,f.now.z]+' 生命 '+f.state.hp+
      ' 成阵 '+(f.state.braced??'未采')+' · '+(f.limits.join?.('/')??'初态')+' '+f.eventRefs.join(' '))
    for(const e of p.events??[]) lines.push('- '+e.ref+' '+JSON.stringify(e.raw))
  }
  return lines.join('\n').trimEnd()+'\n'
}
