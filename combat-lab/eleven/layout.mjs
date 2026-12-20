// Normal initial deployment. Only orders differ, no hand-placed positions,
// injected velocity, damage or forced targeting at contact time.
export const sizes={20:[3,2,2,1,1],34:[4,4,4,2,2],60:[8,7,6,4,4],100:[14,12,10,7,6]}
export function meeting(size,seed,lead,open=false,tight=false){
  const counts=sizes[size],cols=counts[1],rear=tight?-14:-19
  const finish={group:'*',mode:'attack',after:48}
  const ride={name:'中路接敌',rules:[
    finish,{group:'lance',mode:'move',at:[-19,0],cols:counts[3],gap:1.6,until:12},
    {group:'lance',mode:'attack',target:'nearest'},
    {group:'lord',mode:'hold',at:[-26,0]},
    {group:'bow',mode:'hold',at:[-21,0],until:18},
    {group:'*',mode:'hold',at:[-23,0],until:16},{group:'*',mode:'attack'}
  ]}
  const guard={name:open?'让出中路':tight?'前枪紧排':lead?'前枪后盾':'前盾后枪',rules:[
    finish,
    ...(open?[{group:'guard',mode:'move',at:[-22,cols*1.4+3],cols:counts[0],gap:1.25,until:9}]:[]),
    {group:'pike',mode:'hold',at:[lead?-12:rear,0],cols,gap:1.25,leash:0,until:25},
    {group:'guard',mode:'hold',at:[lead?rear:-12,0],cols:counts[0],gap:1.25,leash:0,until:25},
    {group:'lord',mode:'hold',at:[-28,0]},
    {group:'bow',mode:'hold',at:[-20,0],cols:counts[2]},
    {group:'*',mode:'hold',at:[-24,0],until:25},{group:'*',mode:'attack'}
  ]}
  return {native:true,seed,counts,ticks:2400,rules:[ride,guard]}
}
