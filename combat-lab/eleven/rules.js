import {bowInHand,changing} from '../../cavalry.js'

const branches={
  L11:['第十一轮候选',{}],
  tempo11:['只改恢复',{line:false}],
  rank11:['只改列枪',{cadence:null}],
  calm11:['保守恢复',{cadence:[.73,.90,.90,.82]}],
  quick11:['积极恢复',{cadence:[.64,.75,.76,.72]}],
  lock11:['仅取消重叠加速',{cadence:[.70,.70,.70,.70]}],
  wide11:['同时干预驻守枪阵',{stationary:true}],
  advance11:['延续前冲对照',{advance:true}],
  bare11:['原周期和提前列枪',{cadence:[1,1,1,1]}]
}
export const labels=Object.fromEntries(Object.entries(branches).map(([key,[name]])=>[key,name]))
export function variants(K){
  return Object.fromEntries(Object.entries(branches).map(([key,[,delta]])=>{
    const eleven={line:true,advance:false,cadence:[.68,.80,.81,.76],...delta}
    return [key,{...K,eleven}]
  }))
}
export function outcome(n){
  if(n.hit.initial)return 'overlap'
  const edge=n.hit.edge
  if(edge&&(!edge.trustworthy||['slow','flat','slide','uncertain'].includes(edge.type)))return 'weak'
  if(n.code==='shield'||n.mode==='press'||n.hit.part==='shield')return 'guard'
  return 'clean'
}

// Only the next allowed start changes. The entire committed action,
// including its recovery floor and current contacts, belongs to K.
export function recoverAfter(b){
  const [clean,guard,weak,mounted]=b.trial.eleven.cadence
  for(const n of b.notes){
    if(!['land','body','shield'].includes(n.code)||n.mode==='shoot'||n.mode==='charge'||!n.hit)continue
    const u=b.units[n.id],v=b.units[n.target]
    if(!u.hp||!v.hp||u.fall===b.tick||u.charge||changing(u)||bowInHand(u))continue
    const reason=outcome(n)
    const rate=Math.max(u.mounted||u.k===5?mounted:0,{overlap:1,guard,weak,clean}[reason])
    const was=u.ready
    const ready=Math.min(was,Math.max(n.end+15,n.start+Math.round((was-n.start)*rate)))
    b.notes.push({balance:true,code:'recover',tick:b.tick,id:u.id,target:v.id,start:n.start,end:n.end,reason,rate,was,ready})
    u.ready=ready
  }
}
