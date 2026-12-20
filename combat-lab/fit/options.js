export const titles={F:'第五轮组合',grip:'固定握位与枪尾',pose:'姿态盾防',edge:'刃向复查',rest:'原待机盾位',early:'起手即定握位',
  lanes:'出手前查通道',withoutGrip:'沿用旧枪路',withoutPose:'沿用旧盾位',withoutEdge:'沿用旧刃向',
  withoutSpace:'固定轮换路线',noLead:'仅按当前距离',noTail:'忽略后手以后的枪尾'}
export function more(v){
  const make=fit=>({...v,fit})
  const full={grip:true,pose:true,edge:true,lanes:true,lead:true,tail:true,measure:true}
  return {
    F:make(full),rest:make({...full,rest:true}),grip:make({grip:true,lead:true,tail:true}),pose:make({pose:true}),edge:make({edge:true}),
    lanes:make({lanes:true}),withoutGrip:make({pose:true,edge:true,lanes:true}),
    withoutPose:make({...full,pose:false}),withoutEdge:make({...full,edge:false}),
    withoutSpace:make({...full,lanes:false}),noLead:make({...full,lead:false,measure:false}),
    early:make({...full,measure:false}),noTail:make({...full,tail:false})
  }
}
