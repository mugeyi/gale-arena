const settings={
  K:['第十轮候选',{}],
  only10:['只提高细分',{room:false,step:false,wall:false,pace:1}],
  two10:['盾枪恢复两段',{n:2}],
  four10:['每步四段',{n:4}],
  fine10:['每步十六段',{n:16}],
  ref10:['每步三十二段',{n:32}],
  gap10:['恢复原选路与站位',{room:false,step:false}],
  feet10:['关闭侧向让位',{step:false}],
  wall10:['取消提前列枪',{wall:false}],
  pace10:['恢复原近战周期',{pace:1}],
  light10:['较慢连续近战',{pace:.82}],
  mid10:['中速连续近战',{pace:.76}],
  shortWall10:['列枪仅前送十一厘米',{extend:false}],
  bow10:['停射后延长等待',{retry:26}],
  free10:['沿用旧版临射',{line:false}],
  ride10:['取消后骑让行',{yield:false}]
}
export const names=Object.fromEntries(Object.entries(settings).map(([k,[title]])=>[k,title]))
export function options(J){
  return Object.fromEntries(Object.entries(settings).map(([id,[,diff]])=>{
    const test={room:true,step:true,wall:true,pace:.70,n:8,...diff}
    const joint={...J.joint,line:test.line??true,yield:test.yield??true}
    return [id,{...J,joint,test,fit:{...J.fit,substeps:test.n},field:{...J.field,joint,test,long:test.wall&&test.extend!==false}}]
  }))
}
