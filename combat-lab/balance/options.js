// Controls always derive from the sealed R6 branch. Keep each trial explicit.
export const tests={
  bowArc:['只加抛射',{loft:true}],
  bowTune:['只收散布',{precision:true}],
  bowRead:['只修正提前量',{track:true}],
  salvo:['只试齐射分配',{reserve:true}],
  sight:['只试开放射界',{lane:true}],
  checkHit:['只试受击打断',{shock:true}],
  cadence:['只缩短受阻恢复',{retry:true}],
  reins:['只降冲锋加成',{bonus:.75}],
  rushed:['全兵种周期缩短 15%',{rush:true}],
  brittle:['轻伤也强制打断',{shock:true,brittle:true}],
  rain:['抛射与射击校准',{loft:true,precision:true,track:true}],
}
export const candidate={loft:true,precision:true,track:true,reserve:true,lane:true,shock:true,retry:true,predict:.32}
Object.assign(tests,{
  linear:['组合 · 匀速提前量',{...candidate,predict:0}],
  longLead:['组合 · 放宽加速预判',{...candidate,predict:.65}],
  tunnel:['组合 · 保持原射界',{...candidate,lane:false}],
  H:['第七轮组合',candidate],
  flatArc:['组合 · 关闭抛射',{...candidate,loft:false}],
  spread:['组合 · 原瞄准散布',{...candidate,precision:false,track:false,predict:0}],
  pile:['组合 · 不分配齐射',{...candidate,reserve:false}],
  steady:['组合 · 不打断',{...candidate,shock:false}],
  fullRest:['组合 · 原恢复时间',{...candidate,retry:false}],
  lightRide:['组合 · 冲锋加成七五折',{...candidate,bonus:.75}]
})
export const names=Object.fromEntries(Object.entries(tests).map(([k,[label]])=>[k,label]))
export function branch(G){
  return Object.fromEntries(Object.entries(tests).map(([k,[,balance]])=>[k,{...G,balance}]))
}
