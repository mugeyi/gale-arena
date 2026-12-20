const choices={
  I:['第八轮候选',{}],
  currentPose:['仅换动作采样',{only:'latest'}],
  oldPose:['沿用旧轨迹',{latest:false}],
  oldSpread:['恢复七轮散布',{disperse:false}],
  rawSpread:['保持基础散布',{precision:false}],
  oldGroup:['七轮齐射分配',{timed:false}],
  freeGroup:['关闭分配',{reserve:false}],
  oldBreak:['七轮撤射',{commit:false}],
  thinGap:['友军不留余量',{clearance:false}],
  oldGap:['七轮受阻重试',{space:false}],
  oldRide:['七轮骑枪起手',{mounted:false}],
  noTrim:['关闭松弦校正',{track:false}],
  fine8:['箭路每步十六段',{fine:true}]
}
export const names8=Object.fromEntries(Object.entries(choices).map(([k,[name]])=>[k,name]))
export function variants8(H){
  return Object.fromEntries(Object.entries(choices).map(([key,[,change]])=>{
    const base={latest:true,disperse:true,timed:true,commit:true,space:true,mounted:true}
    const flags=change.only?{[change.only]:true}:{...base,...change}
    return [key,{...H,closing:true,fit:{...H.fit,latest:!!flags.latest,clearance:!!flags.space&&flags.clearance!==false},
      field:{...H.field,latest:!!flags.latest,fine:!!flags.fine},balance:{...H.balance,...flags}}]
  }))
}
