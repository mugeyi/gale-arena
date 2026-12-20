import assert from 'node:assert/strict'
export const sum=(a,g)=>a.reduce((x,y)=>x+(g(y)||0),0)
export const aggregate=(rows,variant)=>{
  const a=rows.map(r=>r.branches[variant])
  assert(a.length&&a.every(Boolean),variant)
  const n=a.length,get=g=>+sum(a,x=>g(x.stats,x.extra)).toFixed(3)
  const result={n}
  for(const k of ['fire','land','stopped','people','horse','arrow','arrowMount','arrowWaste','charge','chargeMount','deaths','falls','ticks','drought','contacts','bursts','peak','stack','first'])result[k]=get(s=>s[k])
  for(const k of ['yield','wait','holdFire','wall','denied','break','lane','assign','watch','sidestep','exchange','recover','support'])result[k]=get(s=>s.flags[k])
  for(const k of ['ally','screen','side','self','shaft','overlap','miss','wide'])result[k]=get(s=>s.fails[k])
  for(const k of ['repeat','obstruct','swaps','delayed','drawLost'])result[k]=get((s,e)=>e[k])
  for(const k of ['prepare','land','ally','denied','overlap','miss'])result['charge_'+k]=get((s,e)=>e.charge[k])
  result.maxQuiet=Math.max(...a.map(x=>x.stats.drought))
  result.timeouts=get(s=>s.reason==='timeout')
  result.winners=[0,1,-1].map(w=>get(s=>s.winner===w))
  result.roles=Array.from({length:6},(_,i)=>get(s=>sum(s.teams,t=>t.roles[i])))
  result.seconds=+(result.ticks/n/20).toFixed(2)
  result.friendPct=+(100*result.stopped/(result.fire||1)).toFixed(2)
  result.repeatPct=+(100*result.repeat/(result.obstruct||1)).toFixed(2)
  for(const k of ['shots','hits','landed'])result[k]=[0,1].map(i=>get(s=>s[k][i]))
  result.life=Array.from({length:6},(_,i)=>get((s,e)=>e.life[i]))
  result.interrupt=Object.fromEntries(Array.from(new Set(a.flatMap(r=>Object.keys(r.extra.breaks)))).map(k=>[k,get((s,e)=>e.breaks[k])]))
  result.early=get(s=>s.ticks<1200)
  result.over110=get(s=>s.ticks>2200)
  result.mutual=get(s=>s.reason==='both')
  result.wallGames=get(s=>!!s.flags.wall)
  result.quartiles=[.1,.5,.9].map(p=>a.map(x=>x.stats.ticks).sort((a,b)=>a-b)[Math.floor(p*n)]/20)
  for(const [k,x,y] of [['arrowPct','arrow','people'],['landPct','land','fire'],['stackPct','stack','fire'],['chargePct','charge_land','charge_prepare']])
    result[k]=+(100*result[x]/(result[y]||1)).toFixed(2)
  result.yieldPerCharge=+((result.charge+result.chargeMount)/(result.charge_prepare||1)).toFixed(2)
  result.stallSec=+(result.maxQuiet/20).toFixed(2)
  result.mix=result.roles.map(x=>+(x*100/(result.people||1)).toFixed(2))
  result.active=result.roles.map((x,i)=>+(x*20/(result.life[i]||1)).toFixed(3))
  result.breaksPerMinute=+(result.break*1200/result.ticks).toFixed(2)
  result.repeatPerMinute=+(result.repeat*1200/result.ticks).toFixed(2)
  return result
}

export function compare(rows,keys=['K','L11']){
  const r=Object.fromEntries(keys.map(k=>[k,aggregate(rows,k)]))
  for(const key of keys.filter(k=>k!=='K')){
    const tally=f=>rows.filter(row=>f(row.branches.K.stats,row.branches[key].stats)).length
    r[key==='L11'?'paired':'paired_'+key]={quicker:tally((k,l)=>l.ticks<k.ticks),outcome:tally((k,l)=>l.winner!==k.winner),
    escaped:tally((k,l)=>k.reason==='timeout'&&l.reason!=='timeout'),
    added:tally((k,l)=>k.reason!=='timeout'&&l.reason==='timeout')}
  }
  return r
}
