import {pose,refine,contact,checkGap} from './edge.js'
import {edgeTest} from '../trial/sweep.js'
import {interval} from '../infantry/judge.js'
import {sub,add,unit,cross,mix,segment} from '../infantry/geometry.js'

export function path(k,t,full){
  if(!full)return pose(k,t)
  const i=Math.max(0,Math.min(192,Math.round(64*(t+3))))
  const {path:[a,mid,c],edge}=full.clips[k].samples[i]
  return {a,c,mid,edge:sub(edge,mid)}
}
export function cast(k,centre,radius,table=null,rate=8){
  const body=segment(centre,centre,radius,'body')
  const stroke={clip:k,end:0,target:2}
  const at=t=>{
    const {a,c,mid,edge}=path(k,t,table)
    return {path:[a,mid,c],parts:[segment(a,c,.032,'blade')],edge,centre:[0,0,0],
      t,forward:[1,0,0],receivers:[{id:2,idx:0,body}]}
  }
  let a=at(-3)
  for(let i=1;i<=3*rate;i++){
    const b=at(-3+i/rate)
    const {best}=interval({w:0,target:2},a,b,true,-3)
    if(best){
      const base=edgeTest(a,b,best)
      let edge=base
      if(table){
        const u=(best.t-a.t)/(b.t-a.t)
        const material=v=>mix(v.path[0],v.path[2],best.source)
        const velocity=sub(material(b),material(a)).map(x=>x*rate*20)
        const axis=v=>sub(v.path[2],v.path[0])
        edge=contact(mix(axis(a),axis(b),u),mix(a.edge,b.edge,u),velocity,best.normal,best.source)
      }else if(rate===8)edge=refine(stroke,a,b,best,base)
      return {...best,edge}
    }
    if(!table&&rate===8)checkGap(stroke,a,b)
    a=b
  }
  return null
}
// A stationary calibration sphere tangent to a measured material point.
// Always test the full arc from W-3 to catch any earlier obstruction.
export function probe(k,i,f,angle,r=.06,full=null){
  const {a,c,edge}=path(k,i/8-3,full)
  const axis=unit(sub(c,a)),face=unit(cross(edge,axis)),bevel=unit(cross(axis,face))
  const radial=add(bevel.map(x=>x*Math.cos(angle)),face,Math.sin(angle))
  return add(mix(a,c,f),radial,r+.031)
}
