import assert from 'node:assert/strict'
import {load,previous,out,setup,hash,meta} from './where.mjs'
const {step}=await load('sim.js')
const {frame}=await load('combat-lab/fit/shape.js')
const {interval}=await load('combat-lab/infantry/judge.js')
const {pair}=await load('combat-lab/joint/fixtures.js')
const save=out('receiver')
function find(input,k){
  const b=setup(input,k)
  try{while(!b.result&&b.tick<input.ticks)step(b)}
  catch(e){
    if(!e.stack.includes('trial/sweep.js')||!e.message.includes('rows'))throw e
    for(const u of b.units){
      const s=u.stroke
      if(!u.hp||!s||s.done||s.clip>=6||s.end<b.tick||b.tick<=s.end-3)continue
      const others=b.units.filter(v=>v.hp&&u!==v&&Math.abs(u.x-v.x)<4.5&&Math.abs(u.z-v.z)<4.5)
      let a=frame(u,others,b.tick,0)
      for(let i=1;i<=8;i++){
        const z=frame(u,others,b.tick,i/8)
        const {best:h}=interval({w:0,target:s.target},a,z,true,s.end-3)
        if(h?.code==='shield'&&h.bar>=0&&!a.receivers.find(r=>r.id===h.who).shield){
          const target=b.units[h.who],zones=a.receivers.filter(r=>r.id===h.who).map(r=>[r.zone,r.shield?.rows?.length??0])
          return {input,poses:[u,target],k,seed:input.seed,t:b.tick,id:u.id,target:h.who,role:target.k,clip:s.clip,h,zones,error:e.message}
        }
        if(h)break
        a=z
      }
    }
    throw e
  }
}
const rows=[]
if(process.argv[3]==='old'){
  outer:for(const n of [4,0,1,2,3])for(const d of [1.5,1.32,1.2,1.61,1.04])for(const x of [0,.2,-.2,.35,-.35,.5,-.5]){
    const input=pair(0,3,d,{},{defer:999},26)
    input.blue[0][2]=x
    for(let i=0;i<n;i++)input.red.unshift([0,-46,14+i*2])
    const hit=find(input,'K')
    if(hit){rows.push(hit);break outer}
  }
}else for(const row of previous('mass4').rows.filter(r=>!r.held)){
  for(const k of ['L','rank11','tempo11','quick11']){
    const result=find(row.input,k)
    if(result){rows.push(result);break}
  }
  if(rows.length)break
}
save('repro.json',{rows})
console.log(rows.map(({input,h,...r})=>({...r,bar:h.bar,zone:h.zone})))
