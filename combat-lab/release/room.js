import {basis,weapon,body,plateAt} from '../fit/shape.js'
import {disk,closest} from '../infantry/geometry.js'
import {silhouette} from '../flight/space.js'

// Frozen neighbourhood at the last published pose. The query ranks possible
// motions only. Hits always require the ordinary post-movement sweep.
function parts(w){
  const q=basis(w.x,w.z,w.before,w.sign)
  if(w.k>=3)return silhouette({...w,a:w.before,pa:w.before,px:w.x,pz:w.z},1).parts
  const r=[body(q)]
  if(w.k===0&&w.plate)r.push(...disk(plateAt(w,1).map(q.world)).rows)
  return r
}
function clearance(source,bars,margin=0){
  let gap=9
  for(const r of source)for(const s of bars){
    if(Math.max(r.a[0],r.b[0])+.55<Math.min(s.a[0],s.b[0])||
       Math.min(r.a[0],r.b[0])-.55>Math.max(s.a[0],s.b[0])||
       Math.max(r.a[2],r.b[2])+.55<Math.min(s.a[2],s.b[2])||
       Math.min(r.a[2],r.b[2])-.55>Math.max(s.a[2],s.b[2]))continue
    gap=Math.min(gap,closest(r.a,r.b,s.a,s.b).gap-r.r-s.r-margin)
  }
  return gap
}
export function choose(u,v,live,p,s,picks,index,tick){
  // Keep the same hand, reach and wind-up. Before commitment, a blocked
  // pike may try a slightly different line through the same target.
  if(u.k===1&&u.stalled?.to===v.id&&tick-u.stalled.tick<=165){
    for(const item of picks.slice())for(const delta of [-.10,.05]){
      const yaw=Math.max(-.21,Math.min(.21,item.yaw+delta))
      if(Math.abs(yaw-item.yaw)<=.101)picks.push({...item,yaw,channel:delta})
    }
  }
  const aim=parts(v)
  const walls=[]
  for(const w of live){
    if(w===u||w===v||Math.abs(w.x-u.x)>3.4||Math.abs(w.z-u.z)>3.4)continue
    walls.push(...parts(w))
  }
  if(!walls.length)return index
  let score=-Infinity,best=index
  for(const i of [index,...picks.map((x,i)=>i).filter(i=>i!==index)]){
    const candidate={...s,...picks[i]}
    let space=9,contact=false
    for(let j=0;j<=8;j++){
      const bars=weapon(candidate,-3+j*.375,p).parts
      space=Math.min(space,clearance(bars,walls,u.k===1 ? .035 : .008))
      if(space<-.04)break
      if(clearance(u.k===1?bars.slice(-1):bars,aim)<=.01){
        contact=j>0||!u.k
        break
      }
    }
    if(space>=.005&&contact)return i
    const rating=Math.min(.025,space)+(contact ? .08 : 0)-(picks[i].clip===u.blockedBy?.clip ? .04 : 0)
    if(rating>score){score=rating;best=i}
  }
  return best
}
