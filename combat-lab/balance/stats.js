// Shared by the viewer, replay checks and unattended matches. Allocate a
// simultaneous lethal packet proportionally, without changing any event.
const zero=()=>Array(6).fill(0)
const round=x=>Math.round(x*1e5)/1e5
const team=()=>({people:0,horse:0,waste:0,arrow:0,arrowMount:0,arrowWaste:0,charge:0,chargeMount:0,
  deaths:0,falls:0,fire:0,land:0,stopped:0,blocked:0,roles:zero(),taken:zero()})
export function metrics(first,last,events,notes,end=last.tick){
  const units=first.units,hp=units.map(u=>u.hp),horses=first.mounts.map(m=>m.hp)
  const start=hp.reduce((a,b)=>a+b),teams=[team(),team()],flags={},fails={}
  const m={ticks:end,winner:last.result?.winner??null,reason:last.result?.reason??null,first:null,death:null,tenth:null,quarter:null,
    drought:0,targets:0,peak:0,bursts:0,stack:0,contacts:0,shots:[0,0],hits:[0,0],landed:[0,0],
    inAir:last.arrows.length,teams,flags,fails}
  const count=(obj,k)=>obj[k]=(obj[k]??0)+1
  const names=new Set(),bursts=new Map(),packets=new Map()
  for(const n of notes){
    if(n.tick>end)continue
    if(n.balance)count(flags,n.code)
    else if(n.code==='friend')teams[units[n.id].team].stopped++
    else if(n.mode==='charge'&&n.code==='denied')count(flags,'denied')
    else if(n.code==='wall')count(flags,'wall')
    else if(['ally','screen','self','shaft','overlap','lost','miss','side','bind','wide','rear'].includes(n.code))count(fails,n.code)
  }
  for(const [tick,kind,id,to,damage,,,horse] of events){
    if(tick>end||kind==='end')continue
    const u=units[id],a=teams[u.team]
    if(kind==='death'){a.deaths++;m.death??=tick}
    if(kind==='mount-down')a.falls++
    if(kind==='fire'){
      a.fire++;m.shots[+(u.k===4)]++
      const key=Math.floor((tick-1)/10)+'/'+to
      bursts.set(key,(bursts.get(key)||0)+1)
      names.add(to)
    }
    if(!damage&&!horse)continue
    const key=tick+'/'+to+'/'+Number(!!horse)
    if(!packets.has(key))packets.set(key,{tick,to,horse:!!horse,total:0,rows:[]})
    const p=packets.get(key)
    p.total+=damage||horse
    p.rows.push({kind,u,a,n:damage||horse})
  }
  for(const n of bursts.values()){
    m.peak=Math.max(n,m.peak)
    if(n>=3){m.stack+=n;m.bursts++}
  }
  m.targets=names.size
  let prev=0,loss=0
  for(const {tick,to,horse,total,rows} of packets.values()){
    const v=units[to],t=teams[v.team],pool=horse?horses:hp,j=horse?v.mount:to
    const real=Math.min(pool[j],total)
    pool[j]-=real
    if(!horse)loss+=real
    m.first??=tick
    if(loss>=start*.10)m.tenth??=tick
    if(loss>=start*.25)m.quarter??=tick
    if(prev)m.drought=Math.max(m.drought,tick-prev)
    prev=tick
    for(const {kind,u,a,n} of rows){
      const x=real*n/total
      m.contacts++
      a.waste+=n-x
      if(!horse){a.people+=x;a.roles[u.k]+=x;t.taken[v.k]+=x}
      else a.horse+=x
      if(kind.endsWith('-block'))a.blocked++
      if(kind.startsWith('arrow')){
        a.land++
        m.hits[+(u.k===4)]++
        m.landed[+(u.k===4)]+=x
        a.arrowWaste+=n-x
        a[horse?'arrowMount':'arrow']+=x
      }
      if(kind.startsWith('charge'))a[horse?'chargeMount':'charge']+=x
    }
  }
  m.drought=Math.max(m.drought,end-prev)
  for(const a of teams)for(const [k,v] of Object.entries(a))a[k]=Array.isArray(v)?v.map(round):round(v)
  m.landed=m.landed.map(round)
  for(const k of Object.keys(teams[0]))if(typeof teams[0][k]==='number')m[k]=round(teams[0][k]+teams[1][k])
  return m
}
export const score=r=>metrics(r.tape.seek(0),r.report,r.tape.events,r.notes)
