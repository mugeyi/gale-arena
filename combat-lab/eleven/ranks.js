import {fronts,impact} from '../../conditions.js'
import {dist,wrap} from '../flight/space.js'

// All tests run before either team moves. A local pair may take its last
// approach steps before planting. Never act on the other team's orders.
export function ranks(b,live){
  const riders=live.filter(w=>w.mounted&&w.k===3&&Math.hypot(w.vx,w.vz)>=4.8)
  if(!riders.length){
    for(const u of live)if(u.lineUp)delete u.lineUp
    return
  }
  const files=live.filter(u=>u.k===1&&u.cmd&&!u.cmd.transit&&(u.cmd.mode==='attack'||b.trial.eleven.stationary&&u.cmd.mode==='hold')&&!u.wind&&u.ready<=b.tick+10)
  const requests=new Map()
  const offer=(u,v,dt,side,direct)=>{
    const prior=requests.get(u)
    if(prior&&(prior.direct>direct||prior.direct===direct&&prior.dt<=dt))return
    requests.set(u,{v,dt,side,direct})
  }
  for(const u of files){
    const c=u.sign*Math.cos(u.before),s=u.sign*Math.sin(u.before)
    for(const v of riders){
      if(v.team===u.team||Math.abs(v.x-u.x)>15||Math.abs(v.z-u.z)>15)continue
      const d=dist(u,v)
      if(d>15||d<4.9||!fronts(u,v,u.before))continue
      const speed=impact(v,u)
      if(speed<4.8)continue
      const dt=(d-3.2)/speed
      if(dt>1.65)continue
      const x=v.x-u.x+v.vx*dt,z=v.z-u.z+v.vz*dt
      const side=z*c-x*s
      if(Math.abs(side)>1.3||x*c+z*s<1.8)continue
      let near=null,best=Infinity
      for(const w of files){
        if(w===u||w.team!==u.team||Math.cos(w.before-u.before)<.93)continue
        const dx=w.x-u.x,dz=w.z-u.z
        if(Math.abs(dx*c+dz*s)>.78||dx*dx+dz*dz>2.8**2)continue
        const rank=Math.abs(dz*c-dx*s-side)
        if(rank<best){best=rank;near=w}
      }
      if(!near)continue
      offer(u,v,dt,side,1)
      if(fronts(near,v,near.before)&&dist(near,v)>=4.9)offer(near,v,dt,0,0)
    }
  }
  for(const u of live)if(u.lineUp&&!requests.has(u)){
    const v=b.units[u.lineUp.id]
    if(!u.watch&&files.includes(u)&&v?.hp&&v.mounted&&dist(u,v)<4.9&&
      impact(v,u)>=3.5&&fronts(u,v,u.before)&&u.lineUp.until>=b.tick)
      u.watch={...u.lineUp}
    else delete u.lineUp
  }
  for(const [u,{v,dt,side,direct}] of requests){
    if(u.watch&&u.watch.id!==v.id)continue
    if(!u.watch&&u.lineUp?.id===v.id)u.watch={...u.lineUp}
    if(!u.watch){
      const yaw=direct?Math.max(-.28,Math.min(.28,Math.atan2(side,3.2))):0
      u.watch={id:v.id,from:b.tick,axis:wrap(u.before+yaw)}
      b.notes.push({balance:true,code:direct?'watch':'support',id:u.id,target:v.id,tick:b.tick})
    }
    u.lineUp={id:v.id,from:u.watch.from,axis:u.watch.axis,until:b.tick+10}
    if(!b.trial.eleven.advance||dt<.75||u.cmd.mode!=='attack'||u.speed<.6)continue
    const free=live.every(w=>{
      if(w===u||Math.abs(w.x-u.x)>2.4||Math.abs(w.z-u.z)>2.4)return true
      const x=w.x-u.x,z=w.z-u.z,c=u.sign*Math.cos(u.before),s=u.sign*Math.sin(u.before)
      return x*c+z*s<=0||Math.abs(x*s-z*c)>w.r+u.r+.06
    })
    if(!free)continue
    u.watch.advance=true
    if(u.watch.from===b.tick)b.notes.push({balance:true,code:'braceStep',id:u.id,target:v.id,tick:b.tick})
  }
}
