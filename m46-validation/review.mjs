// Post-run reader only, no engine imports. Optional filter, e.g. H-P1-2.
import {dir,read} from './io.mjs'
const rows=read(dir+'results.json').results
const q=x=>Math.round(x*100)/100
const show=(...a)=>console.log(...a.map(x=>JSON.stringify(x)))
for(const r of rows.filter(r=>!r.job.side&&r.job.block.startsWith(process.argv[2]??''))){
  const x=read(r.trace)
  show(r.job.id,r.result,r.comparison.fork?.t??null,'common',r.common.end,
    'damage, taken, lord damage',r.common.damage,r.common.taken,r.common.lordDamage)
  if(r.job.topic==='T'){
    const active=x.frames.filter(f=>f.t>80&&f.t<240)
    show('t size ahead dxMean deltaCenter globalVX localVX raw same fast physical count on')
    for(const {t,wall:w} of active)show(t,w.w.size,w.w.ahead,w.dx,w.delta,w.meanVX,w.selectedVX,
      w.raw,w.same,w.speed,w.physical,w.actual.count,w.actual.on)
    show('switch or low outside/inside',x.frames.filter(f=>['switch','low'].includes(f.wall.overlap)).map(f=>f.t))
    show('four gates on this trace',r.diagnostic.variants)
    continue
  }
  const w=x.frames.filter(f=>f.guard.inWindow),start=w[0]?.t
  if(start===undefined)continue
  show('t mounted threats, A, old team, transit, B, slot, pose, readyScreen, [rider, wind, mode, target, transit]')
  for(const {t,guard:h} of x.frames.filter(f=>f.t>=start&&f.t<=start+180))
    show(t,h.threat.map(v=>v[0]+50),h.A,h.n,h.trans,h.B,h.slot,h.pose,h.readyScreen,
      h.participants.map(u=>[u.idx,u.wind,u.job?.[1],u.job?.[2],u.job?.[5]]))
  for(const k of ['A','slot','pose']){
    const all=x.frames.filter(f=>f.guard.n>=3&&f.guard.alive>=3)
    show(k,'whole battle, early/late ticks vs B',
      ...[true,false].map(v=>all.filter(({guard:g})=>(g[k]>=3)===v&&(g.B>=3)!==v).map(f=>f.t)))
  }
  const span=x.rows.slice(start,start+120)
  for(const [lo,hi] of [[14,18],[43,44],[45,48]]){
    const inGroup=i=>i>=lo&&i<=hi
    const hits=span.flatMap(a=>a.hits.filter(h=>inGroup(h.src)))
    show([lo,hi],'120 ticks shots, hits, effective hp/mount',
      span.flatMap(a=>a.fires.filter(e=>inGroup(e[0]))).length,hits.length,
      ...[0,1].map(k=>q(hits.filter(h=>h.mount===k).reduce((s,h)=>s+h.effective,0))))
  }
  for(const [name,m] of Object.entries(r.windows))
    show(name,'threat, close, lord, pair',m.threat,m.close,m.lordDamage,m.group.pair)
  const archive=read(r.battle)
  const candidates=new Set()
  for(const f of w){
    for(const p of f.guard.participants)if(p.received)candidates.add(p.job[2])
    for(const p of f.guard.threat)candidates.add(p[0]+50)
  }
  for(const i of candidates)show('enemy, initial order at alert, fall, death, mounted danger ticks, close ticks',
    i,x.dispatch[start/10].commands[i],archive.units[i].fall,archive.units[i].dead,
    x.rows.filter(a=>a.targets.includes(i)).length,x.rows.filter(a=>a.close.includes(i)).length)
  for(const a of x.rows){
    const fires=a.fires.filter(e=>[43,44].includes(e[0])&&a.t>start&&a.t<=start+120)
    const hits=a.hits.filter(h=>h.dst===49||([43,44].includes(h.src)&&a.t>start&&a.t<=start+120)||
      (h.src>=14&&h.src<=18&&h.threat))
    if(fires.length||hits.length)show(a.t,'fire/hit',fires,hits)
  }
}
