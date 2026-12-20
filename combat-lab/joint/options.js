const versions={
  J:['第九轮联合候选',{}],
  roles9:['只补角色和接触面',{line:false,space:false,yield:false,pair:false}],
  shot9:['取消临射检查',{line:false}],
  row9:['恢复原重试间隔',{space:false}],
  ride9:['取消骑兵让行',{yield:false}],
  wall9:['恢复三人拒马',{pair:false}],
  fine9:['加密武器与箭路',{fine:true}]
}
export const names9=Object.fromEntries(Object.entries(versions).map(([id,[title]])=>[id,title]))
export function variants9(I){
  return Object.fromEntries(Object.entries(versions).map(([id,[,patch]])=>{
    const joint={line:true,space:true,yield:true,pair:true,...patch}
    return [id,{...I,joint,fit:{...I.fit,joint:true},field:{...I.field,joint,fine:!!joint.fine}}]
  }))
}
