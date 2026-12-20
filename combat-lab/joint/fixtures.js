const attack={group:'*',mode:'attack'}
const policy=rules=>({name:'第九轮定点对照',rules})
const retreat={group:'lord',mode:'move',at:[-52,0],face:0}
export function pair(k,t,d,options={},guard={},ticks=46,def=[]){
  const side=(role,x,args)=>role===5?[]:[[role,x,0,0,args]]
  const boss=(role,x,args)=>role===5?[x,0,0,args]:null
  return {seed:17,ticks,red:side(k,0,options),blue:side(t,d,guard),
    captains:[boss(k,0,options),boss(t,d,guard)],
    rules:[policy(k===5?[attack]:[retreat,attack]),policy(t===5?(def.length?def:[{group:'bow',mode:'attack'}]):[retreat,...def])]}
}

// Historical falls at negative ticks are confined to laboratory fixtures.
// Build the same state as a published dismount. No artificial damage event.
export function deploy(b,input,unseat,recover){
  if(!input?.captains)return b
  for(const u of b.units){
    if(u.k===5&&input.captains[u.team]){
      const [x,z,a,props]=input.captains[u.team]
      Object.assign(u,{x,z,a},props)
    }
    const horse=b.mounts[u.mount]
    if(u.horseHP!=null){horse.hp=u.horseHP;delete u.horseHP}
    if(u.grounded){
      horse.hp=0
      b.tick=-90
      unseat(b,u)
      b.tick=-60
      recover(b,u)
      b.tick=0
      b.events.length=0
      delete u.grounded
    }
    if(u.kit===1&&u.k===4)u.buckler=true
  }
  return b
}
export function addCases(trials){
  const add=(key,title,input)=>{
    if(trials[key])throw Error(key)
    trials[key]={key,title,input,group:'第九轮联合验收'}
  }
  const down={grounded:true,defer:999},blade={...down,kit:1}
  add('switchBow','步弓拔剑',pair(2,1,1.56,{}, {},180,[attack]))
  add('switchRider','弓骑拔剑',pair(4,1,1.56,{}, {},180,[attack]))
  add('loseBow','弓骑失马',pair(4,0,1.22,{horseHP:1},{},160,[attack]))
  add('captainCut','主将骑战 · 对步兵',pair(5,1,1.84))
  add('captainFoot','主将落马 · 对步兵',pair(5,1,1.53,down))
  add('captains','两军主将对决',pair(5,5,1.91,{},{},200,[attack]))
  add('swordHorse','直剑对骑手',pair(0,3,1.51))
  add('spearLord','长枪对主将',pair(1,5,2.52))
  add('swordDown','直剑对落马枪骑',pair(0,3,1.46,{},down))
  add('footLancer','落马枪骑 · 骑枪',pair(3,1,2.46,down))
  add('footSidearm','落马枪骑 · 佩剑',pair(3,0,1.55,blade))
  add('footRider','落马弓骑 · 佩剑',pair(4,1,1.56,blade))
  add('footArcher','落马弓骑 · 射箭',pair(4,1,10,down))
  add('loseHorse','主将失马后起身',pair(5,0,1.22,{horseHP:1},{},140,[attack]))
  add('changeLance','换装中落马',pair(3,0,1.22,{horseHP:1,change:{to:1,start:0,end:18,reason:'pressure'},ready:19,pending:18},{},128,[attack]))
}
