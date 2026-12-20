export const titles={G:'第六轮组合',arc:'只改箭路',aim:'箭路与瞄准',chargeOnly:'只改骑枪冲锋',
  row:'冲锋与拒马',steel:'只改主动近战',freeAim:'不提前定瞄',freeSeat:'取消骑射限制',
  clearAir:'忽略友军挡箭',noSet:'不要求拒马准备',noWall:'沿用成阵减伤',native:'固定持盾靶轨迹',noSteel:'沿用旧主动近战',
  longSet:'拒马前送 22 cm',lateAim:'提前一步定瞄',fine:'箭路每步十六段',sector:'保留成阵强制减速',
  wide:'放宽步兵截箭范围',wideTrack:'放宽截箭并跟瞄',seatAngle:'只限骑射角度',seatDrift:'只加骑射漂移'}
export function expand(F){
  const full={arc:true,aim:true,seat:true,ally:true,charge:true,wall:true,delay:6,steel:true}
  const make=field=>({...F,field})
  const air={arc:true,ally:true}
  const G=make(full)
  return {G,arc:make(air),aim:make({...air,aim:true}),chargeOnly:make({charge:true}),
    row:make({charge:true,wall:true,delay:6}),steel:make({steel:true}),
    freeAim:make({...full,aim:false}),freeSeat:make({...full,seat:false}),clearAir:make({...full,ally:false}),
    noSet:make({...full,delay:1}),noWall:make({...full,wall:false}),native:make({...full,fixedTarget:true}),
    borrow:make({...full,borrow:true,fixedTarget:true}),
    noSteel:make({...full,steel:false}),wait:make({...full,wait:true}),rawAim:make({...full,rawAim:true}),
    flinch:make({...full,flinch:true}),longSet:make({...full,long:true}),lateAim:make({...full,late:true}),
    wide:make({...full,wide:true}),wideTrack:make({...full,wide:true,aim:false}),
    seatAngle:make({...full,noDrift:true}),seatDrift:make({...full,noCone:true}),
    fine:make({...full,fine:true}),sector:make({...full,sector:true}),oldPike:make({...full,oldPike:true})}
}
titles.wait='拒马原持枪位置'
titles.borrow='弓骑借用枪骑剑路'
titles.rawAim='骑乘近战不校向'
titles.flinch='满弓受击撤射'
titles.oldPike='保留对马单点刺击'
