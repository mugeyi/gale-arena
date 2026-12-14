// Read-only instrumentation. All identities in the evidence are relative to the subject.
// ally idx, enemy 50+idx. Positions and velocities point along own +x.
import assert from 'node:assert/strict'
import { shieldLine } from '../local.js'
import { formed, fronts } from '../conditions.js'
import { sha } from './io.mjs'
const q=x=>Math.round(x*1e5)/1e5||0
const d=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const avg=(list,fn)=>list.length?list.reduce((s,u)=>s+fn(u),0)/list.length:null
const tally=(xs,fn)=>xs.filter(fn).length
const ids=xs=>xs.map(x=>x.idx)
const pick=(u,sign)=>[u.idx,u.x*sign,u.z*sign,u.vx*sign,u.vz*sign]
const near=(v,r)=>u=>q(Math.sqrt((u.x-v.x)**2+(u.z-v.z)**2))<=r
const armed=u=>!!(u?.hp&&u.k===3&&u.mounted)

// Reconstruct membership, not just the rounded scalar fields of shieldLine.
function trend(b,S,enemy,sign) {
  const all=enemy.map(u=>({role:u.k,index:u.j,x:u.x*sign,z:u.z*sign,vx:u.vx*sign,vz:u.vz*sign,unhorsed:!!u.fall}))
  const w=shieldLine(all), guards=all.filter(u=>u.role===0)
  const line=guards.slice().sort((a,b)=>a.z-b.z||a.x-b.x)
  let selected=[],center=0
  for(let i=0;i<line.length;i++){
    let min=line[i].x,max=min,total=0
    for(let j=i;j<line.length;j++){
      const v=line[j]
      min=Math.min(min,v.x);max=Math.max(max,v.x)
      if(max-min>2||(j>i&&v.z-line[j-1].z>2.3))break
      total+=v.x
      const n=j-i+1
      if(n>selected.length||(n===selected.length&&total/n<center)){
        center=total/n;selected=line.slice(i,j+1)
      }
    }
  }
  assert.equal(selected.length,w.size)
  assert.equal(q(center),w.x)
  const old=S.frames.at(-1)?.wall, prev=old?.members??[]
  const members=selected.map(x=>x.index)
  const common=selected.filter(u=>prev.includes(u.index)).map(u=>{
    const a=old.guards.find(x=>x.index===u.index)
    return {id:u.index,dx:u.x-a.x,dz:u.z-a.z,vx:u.vx,vz:u.vz}
  })
  const drop=prev.filter(k=>!members.includes(k)), added=members.filter(k=>!prev.includes(k))
  const gone=(old?.guards||[]).filter(u=>!guards.some(x=>x.index===u.index)).map(u=>u.index)
  const overlap=!prev.length||!members.length?'none':!common.length?'switch':
    common.length*2<Math.min(prev.length,members.length)?'low':drop.length||added.length?'changed':'stable'
  const delta=q((old?.w.x??0)-w.x)
  const forward=tally(common,u=>u.dx<0), dx=avg(common,u=>u.dx)
  const physical=!['stable','changed'].includes(overlap)?'unknown':
    forward*2>common.length&&dx<0&&delta>0?'support':
    forward*2<=common.length&&dx>=0?'contrary':'unknown'
  const meanVX=avg(guards,u=>u.vx),selectedVX=avg(selected,u=>u.vx)
  const raw=w.size>6&&w.width>6&&w.x>0&&w.x<32&&w.ahead<3&&delta>0.45&&delta<1.6
  const same=w.size>0&&w.size===prev.length, speed=!!guards.length&&q(q(guards.reduce((n,v)=>n+v.vx,0))/guards.length)<-0.5
  return {guards,w,members,common,drop,added,gone,overlap,physical,delta,deltaZ:old?q(w.z-old.w.z):null,dx,forward,meanVX,selectedVX,
    raw,same,speed,eligible:b.tick>80&&b.tick<240&&raw,shadow:{}}
}

function escort(b,S,ours,enemies,lord,sign,id) {
  const time=b.tick/20, memory=b.memory[S.side]
  const pikes=ours.filter(u=>u.k===1&&u.j<5)
  const ordered=pikes.filter(u=>u.cmd?.group===3)
  const danger=Math.min(...enemies.map(u=>d(lord,u)))
  const threat=enemies.filter(u=>armed(u)&&near(lord,12)(u))
  const before=S.frames.at(-1)?.guard?.newRoster??[]
  const slot={x:lord.x+sign*2,z:lord.z}
  const data=pikes.map(u=>{
    const a=u.cmd, prior=a?.group===3,dist=d(lord,u)
    const readiness=!a?.transit&&!u.wind&&u.ready<=b.tick
    const geometry=threat.map(e=>{
      const x=(u.x-lord.x)*sign,z=(u.z-lord.z)*sign
      const vx=(e.x-lord.x)*sign,vz=(e.z-lord.z)*sign,len=d(lord,e)||1e-9
      const projection=(x*vx+z*vz)/len, lateral=Math.abs(x*vz-z*vx)/len
      return {enemy:e.idx,d:d(u,e),face:fronts(u,e),inReach:d(u,e)<=2.65,
        projection,lateral,screen:projection>0&&projection<len&&lateral<=1.5}
    })
    return {pose:pick(u,sign),hp:u.hp,dist,rule:a?.group??-1,prior,transit:!!a?.transit,
      error:prior?d(a,u):null,arrived:prior&&d(a,u)<1.2,braced:formed(u,b.units.filter(x=>x.hp)),
      facing:u.a,oldTarget:id(a?.target),oldSlot:prior?[a.x*sign,a.z*sign]:null,wind:u.wind,readyIn:Math.max(0,u.ready-b.tick),
      contact:u.contact,readiness,geometry,slot:d(u,slot)<=3}
  })
  const A=tally(pikes,near(lord,4)), n=ordered.length, trans=tally(ordered,u=>u.cmd.transit)
  const m2=danger<12?time+5:memory[2]
  const released=!!memory[3]||enemies.length<32||time>30
  if(S.deadline===undefined&&time<m2&&danger<12&&!released)S.deadline=time+3
  const inWindow=S.deadline!==undefined&&time<S.deadline&&time<m2&&!released
  const open=inWindow&&!S.closed&&threat.length>0&&A<3
  if(S.deadline!==undefined&&!open)S.closed=true
  const participants=[43,44].map(idx=>{
    const u=ours.find(u=>u.idx===idx)
    return {idx,alive:!!u,mounted:!!u?.mounted,wind:u?.wind??null,eligible:!!(open&&u?.mounted&&!u.wind),
      pose:u?pick(u,sign):null,previous:u?.cmd?.group??-1}
  })
  return {danger,threat:threat.map(u=>pick(u,sign)),deadline:S.deadline??null,inWindow,open,released,
    A,n,trans,B:n-trans,slot:tally(data,u=>u.slot),pose:tally(data,u=>u.slot&&u.braced),
    readyScreen:tally(data,u=>u.prior&&u.readiness&&u.geometry.some(g=>g.screen&&g.face)),
    data,oldRoster:ids(ordered),lost:before.filter(i=>!ids(ordered).includes(i)),alive:pikes.length,
    noOld:!n,first:b.tick===0,participants}
}

function complete(b,S,f,ours,id,sign){
  const m=b.memory[S.side]
  if(f.wall){
    const w=f.wall
    for(const [name,flag] of Object.entries({base:true,size:w.same,velocity:w.speed,both:w.same&&w.speed})){
      const prev=S.frames.at(-1)?.wall.shadow[name]??{}
      const count=f.t>80&&w.raw&&flag?Math.min(3,(prev.count||0)+1):0
      const ahead=w.w.ahead>4?Math.min(2,(prev.ahead||0)+1):0
      const cancelled=!!prev.cancelled||(f.t<240&&!!prev.on&&ahead===2)
      const on=!cancelled&&(!!prev.on||(f.t<240&&count===3))
      w.shadow[name]={count,ahead,cancelled,on,rise:on&&!prev.on,fall:!!prev.on&&!on}
    }
    const actual=w.shadow[S.variant?'both':'base']
    assert.equal(m[3],+(w.raw&&(!S.variant||w.same&&w.speed)))
    assert.equal(m[4],actual.count);assert.equal(m[0],+actual.on);assert.equal(m[6],+actual.cancelled)
    w.actual=actual
    w.formation=ours.filter(u=>[2,3].includes(u.cmd?.group)).map(u=>[u.idx,u.cmd.group,u.cmd.x*sign,u.cmd.z*sign])
  }else{
    const h=f.guard
    if(S.variant)assert.deepEqual(m.slice(12),[h.A,h.threat.length,h.deadline??0,+h.open])
    h.newRoster=ids(ours.filter(u=>u.cmd?.group===3))
    h.join=h.newRoster.filter(i=>!h.oldRoster.includes(i))
    h.leave=h.oldRoster.filter(i=>!h.newRoster.includes(i))
    for(const p of h.participants){
      const u=ours.find(x=>x.idx===p.idx),c=u?.cmd
      p.received=!!(S.variant&&c?.group===7)
      assert.equal(p.received,S.variant&&p.eligible)
      p.job=c?[c.group,c.mode,id(c.target),c.x*sign,c.z*sign,!!c.transit]:null
      p.threatTarget=!!c&&h.threat.some(a=>50+a[0]===id(c.target))
    }
  }
  S.frames.push(f)
}

// Compact additive measurements. Hit events carry effective damage after simultaneous overkill.
const groupOf=i=>i<50?(i>=14&&i<19?'guard':i===43||i===44?'pair':'other'):'enemy'
const commands=(u,id,sign)=>{
  const c=u.cmd
  return c?[c.mode,id(c.target),c.x*sign,c.z*sign,c.face,c.ox,c.oz,c.pace,!!c.transit,
    c.range,c.ignore,c.leash,c.kitPolicy??'auto']:null
}
const stamp=x=>sha(JSON.stringify(x))
export function watch(b,job,step) {
  const {topic,side,plan}=job, variant=plan===topic, sign=1-2*side
  const id=i=>i==null||i<0?-1:(i+50*side)%100
  const roster=Array.from({length:100},(_,i)=>b.units[id(i)])
  const S={variant,side,frames:[]}, rows=[], signatures=[], dispatch=[], associated=new Map()
  const lord=roster[49]
  while(!b.result){
    const t=b.tick, live=roster.filter(u=>u.hp)
    const ours=live.filter(u=>u.team===side),enemies=live.filter(u=>u.team!==side)
    const targets=enemies.filter(u=>armed(u)&&near(lord,12)(u)).map(u=>id(u.id))
    const close=enemies.filter(near(lord,4)).map(u=>id(u.id))
    const f={t}
    if(t%10===0){
      if(topic==='H')f.guard=escort(b,S,ours,enemies,lord,sign,id)
      else f.wall=trend(b,S,enemies,sign)
    }
    const before=roster.map(u=>[u.hp,b.mounts[u.mount]?.hp??0,u.wind,u.x,u.z])
    const start=b.events.length
    step(b)
    if(t%10===0){
      complete(b,S,f,ours,id,sign)
      dispatch.push({t,commands:roster.map((u,i)=>before[i][0]?commands(u,id,sign):null),
        rules:roster.map((u,i)=>before[i][0]?u.cmd?.group??-1:null),memory:[b.memory[side].slice(),b.memory[1-side].slice()]})
    }
    const raw=b.events.slice(start)
    const hits=raw.filter(e=>e[4]>0||e[7]>0).map(e=>({k:e[1],src:id(e[2]),dst:id(e[3]),mount:+!!e[7],amount:e[4]||e[7]}))
    const fires=raw.filter(e=>e[1]==='fire').map(e=>[id(e[2]),id(e[3]),targets.includes(id(e[3]))])
    for(const [i,j,threat] of fires){
      const a=b.arrows.find(p=>p.id===id(i)&&p.start===b.tick)
      associated.set(i+'/'+a.end,{tick:b.tick,target:j,threat,order:roster[i].cmd?.group??-1})
    }
    for(const h of hits){
      const total=hits.filter(x=>x.dst===h.dst&&x.mount===h.mount).reduce((n,x)=>n+x.amount,0)
      h.effective=h.amount*Math.min(total,before[h.dst][h.mount])/total
      h.threat=targets.includes(h.dst)
      if(h.k.startsWith('arrow'))h.origin=associated.get(h.src+'/'+b.tick)
    }
    hits.sort((a,b)=>a.src-b.src||a.dst-b.dst||a.k.localeCompare(b.k))
    fires.sort((a,b)=>a[0]-b[0])
    const action=[]
    for(const u of ours){
      if(topic!=='H'||groupOf(u.idx)==='other')continue
      const i=u.idx, c=u.cmd, target=id(c?.target), aim=id(u.aim)
      action.push({i,order:c?.group??-1,target,targetThreat:targets.includes(target),
        aim,wind:u.wind,ready:u.ready,windStart:!before[i][2]&&u.wind>0,
        aimThreat:targets.includes(aim),contact:u.contact,pose:pick(u,sign),
        travel:d(u,{x:before[i][3],z:before[i][4]}),transit:!!c?.transit,kit:u.kit??0,
        braced:!!u.braced,oldPost:Math.hypot(u.x*sign+11,u.z*sign+12)<=5})
    }
    const danger=Math.min(...enemies.map(u=>Math.hypot(before[id(u.id)][3]-before[49][3],before[id(u.id)][4]-before[49][4])))
    const line=ours.filter(u=>u.k<2)
    rows.push({t:t+1,targets,close,danger,fires,hits,action,
      lineContact:tally(line,u=>u.contact),lineSet:tally(line,u=>u.cmd?.mode==='hold'&&d(u,u.cmd)<1.2),
      formed:tally(line,u=>u.braced),lord:[lord.hp,b.mounts[lord.mount].hp,lord.fall],
      alive:tally(ours,u=>u.hp>0),enemyAlive:tally(enemies,u=>u.hp>0)})
    // Compare the same colour across plans. Remove only rule/column labels from commands.
    // Runtime passes can retain the label of an old command; map shifted H rules back.
    const original=(g,i)=>topic==='H'&&variant&&b.units[i]?.team===side&&g>=8?g-1:g
    const state=stamp([b.tick,b.units.map(u=>{
      const {cmd,...rest}=u
      return [rest,u.hp?commands(u,id,sign):null]
    }),b.mounts,b.arrows,b.result,b.passes?.map((r,i)=>r&&({...r,group:original(r.group,i)}))])
    const mirror=stamp(roster.map(u=>[u.k,u.j,u.x*sign,u.z*sign,u.vx*sign,u.vz*sign,u.a,u.speed,u.hp,u.kit,u.mounted,
      u.wind,u.ready,u.jam,u.braced,u.contact,u.run,u.fall,u.up,b.mounts[u.mount]?.hp,id(u.aim),commands(u,id,sign)]))
    signatures.push([state,stamp(raw),mirror])
  }
  return {frames:S.frames,rows,dispatch,signatures}
}
export function compare(a,b) {
  const n=Math.min(a.rows.length,b.rows.length)
  let fork=null,raw=null,mem=null
  for(let i=0;i<Math.ceil(n/10);i++){
    const x=a.dispatch[i],y=b.dispatch[i]
    if(raw===null&&stamp(x.rules)!==stamp(y.rules))raw=x.t
    if(mem===null&&stamp(x.memory)!==stamp(y.memory))mem=x.t
    if(!fork&&stamp(x.commands)!==stamp(y.commands)){
      fork={t:x.t,changed:x.commands.flatMap((c,k)=>stamp(c)!==stamp(y.commands[k])?[{i:k,from:c,to:y.commands[k]}]:[])}
    }
  }
  const checked=fork?.t??n
  for(let i=0;i<checked;i++)
    assert.deepEqual(a.signatures[i].slice(0,2),b.signatures[i].slice(0,2),'pre-fork state or ordered event '+(i+1))
  if(!fork)assert.equal(a.rows.length,b.rows.length)
  return {n,fork,raw,mem,checked,physicalAndOrderedEvents:true}
}
export function mirrored(x){
  return {frames:stamp(x.frames),actions:stamp(x.rows),orders:stamp(x.dispatch),motion:stamp(x.signatures.map(r=>r[2]))}
}

const sum=(rows,fn)=>q(rows.reduce((n,r)=>n+Number(fn(r)),0))
const first=(rows,fn)=>rows.find(fn)?.t??null
const countBy=(rows,fn)=>Object.fromEntries([...Map.groupBy(rows,fn)].map(([k,g])=>[k,g.length]))
function chain(rows,predicate){
  let streak=0,max=0
  for(const r of rows){
    streak=predicate(r)?streak+1:0
    max=Math.max(max,streak)
  }
  return max
}
export function diagnostic(x,n) {
  const fs=x.frames.filter(f=>f.t<n)
  if(fs[0].wall){
    const period=fs.filter(f=>f.t>80&&f.t<240)
    const eligible=period.filter(f=>f.wall.raw)
    const variants={}
    for(const [k,fn] of Object.entries({base:w=>true,size:w=>w.same,velocity:w=>w.speed,both:w=>w.same&&w.speed})){
      const rise=first(period,f=>f.wall.shadow[k].rise)
      const evidence=rise===null?[]:period.filter(f=>f.t<=rise&&f.t>rise-30).map(f=>f.wall.physical)
      variants[k]={kept:countBy(eligible.filter(f=>fn(f.wall)),f=>f.wall.physical),
        filtered:countBy(eligible.filter(f=>!fn(f.wall)),f=>f.wall.physical),
        rise,cancel:first(period,f=>f.wall.shadow[k].fall),evidence}
    }
    return {opportunities:period.length,comparability:countBy(period,f=>f.wall.overlap),
      losses:sum(period,f=>f.wall.gone.length),eligible:eligible.length,variants,
      trigger:first(fs,f=>f.wall.actual.rise),cancel:first(fs,f=>f.wall.actual.fall),
      issued:sum(fs,f=>f.wall.formation.length)}
  }
  const w=fs.filter(f=>f.guard.inWindow)
  const viable=f=>f.guard.n>=3&&f.guard.alive>=3
  const proxies={}
  for(const k of ['A','slot','pose']){
    const mismatch=f=>viable(f)&&(f.guard[k]>=3)!==(f.guard.B>=3)
    proxies[k]={compared:tally(w,viable),early:tally(w,f=>mismatch(f)&&f.guard[k]>=3),
      late:tally(w,f=>mismatch(f)&&f.guard[k]<3),
      earlyRun:chain(w,f=>mismatch(f)&&f.guard[k]>=3),lateRun:chain(w,f=>mismatch(f)&&f.guard[k]<3)}
  }
  return {window:w.map(f=>f.t),proxies,noOld:tally(w,f=>!f.guard.n),
    few:tally(w,f=>f.guard.alive<3),empty:tally(w,f=>!f.guard.alive),
    nearTransit:sum(w,f=>tally(f.guard.data,u=>u.prior&&u.dist<=4&&u.transit)),
    farNot:sum(w,f=>tally(f.guard.data,u=>u.prior&&u.dist>4&&!u.transit)),
    eligible:sum(w,f=>tally(f.guard.participants,u=>u.eligible)),
    sent:sum(w,f=>tally(f.guard.participants,u=>u.received)),
    firstSent:first(fs,f=>f.guard.participants.some(u=>u.received))}
}
export function metrics(x,end,start=0){
  const r=x.rows.slice(start,end)
  if(!r.length)return null
  const hits=r.flatMap(v=>v.hits), fires=r.flatMap(v=>v.fires)
  const damage=events=>[events.length,sum(events.filter(h=>!h.mount),h=>h.effective),sum(events.filter(h=>h.mount),h=>h.effective)]
  const origin=groupOf
  const group={}
  for(const k of ['guard','pair','other']){
    const out=hits.filter(h=>h.src<50&&origin(h.src)===k)
    const attacks=r.flatMap(v=>v.action).filter(a=>origin(a.i)===k)
    group[k]={out:damage(out),vsThreat:damage(out.filter(h=>h.threat)),
      fromThreatShot:damage(out.filter(h=>h.origin?.threat)),incoming:damage(hits.filter(h=>h.dst<50&&origin(h.dst)===k)),
      shots:tally(fires,f=>f[0]<50&&origin(f[0])===k),
      aimedShot:tally(fires,f=>f[0]<50&&origin(f[0])===k&&f[2])}
    if(k==='guard'||k==='pair'){
      const orders=sum(r,v=>tally(v.action,a=>origin(a.i)===k&&a.order===(k==='guard'?3:7)))
      group[k].atIndex=orders
    }
    if(attacks.length)Object.assign(group[k],{travel:sum(attacks,a=>a.travel),post:tally(attacks,a=>a.oldPost),
      targetThreat:tally(attacks,a=>a.targetThreat),starts:tally(attacks,a=>a.windStart),
      vsStarts:tally(attacks,a=>a.windStart&&a.aimThreat),contact:tally(attacks,a=>a.contact)})
  }
  return {start,end,group,damage:damage(hits.filter(h=>h.src<50)),taken:damage(hits.filter(h=>h.dst<50)),
    lordDamage:damage(hits.filter(h=>h.dst===49)),firstHit:first(r,v=>v.hits.some(h=>h.dst===49)),
    firstLine:first(r,v=>v.lineContact>0),lineContact:sum(r,v=>v.lineContact),lineSet:sum(r,v=>v.lineSet),
    braced:sum(r,v=>v.formed),firstThreat:first(r,v=>v.targets.length),threat:sum(r,v=>v.targets.length),
    close:sum(r,v=>v.close.length),danger:q(Math.min(...r.map(v=>v.danger))),
    lord:r.at(-1).lord,alive:r.at(-1).alive,enemyAlive:r.at(-1).enemyAlive}
}
export function intervals(x,n){
  const t=x.frames.find(f=>f.guard?.inWindow)?.t
  if(t===undefined)return x.frames[0].wall?{early:metrics(x,Math.min(n,760))}:{}
  return {before:metrics(x,t,Math.max(0,t-60)),during:metrics(x,Math.min(t+60,n),t),
    after:metrics(x,Math.min(t+120,n),t+60)}
}
