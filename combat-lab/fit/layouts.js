export function extend(trials){
  const attack={group:'*',mode:'attack'},pike={...attack,group:'pike'}
  const fixed=(key,title,red,blue,off=[attack],def=[],ticks=26,group='第五轮专项')=>{
    const input=structuredClone(trials.front.input)
    Object.assign(input,{red,blue,ticks})
    input.rules[0].rules.splice(1,1,...off)
    input.rules[1].rules.push(...def)
    trials[key]={key,title,input,group}
  }
  const rear=(key,title,z,x=-2.15)=>fixed(key,title,[[1,0],[2,x,z]],[[1,1.05]],[pike])
  rear('tail','短握枪尾遇后排',.58)
  rear('sideRoom','后排横移让开',1.42)
  rear('offset','后排留下单侧通道',.24)
  fixed('shieldTip','枪尖只能碰盾',[[1,0]],[[0,2.65]])
  fixed('level','长刺临界接盾',[[1,0]],[[0,2.42]])
  fixed('gather','原地起步迎枪',[[1,0]],[[0,2.35]],[pike],[attack],90)
  fixed('shoulder','贴列同时出剑',[[0,0],[0,0,.94]],[[0,1.02],[0,1.02,.94]],[attack],[attack],150)
  fixed('twoSides','盾击左右都被占用',[[0,0],[1,.32,-.91],[1,.32,.91]],[[1,1.04]],
    [{...attack,group:'guard'}],[],110)
  fixed('fence','前敌遮挡后排',[[0,0]],[[0,.90,.08],[2,1.42,-.70]],
    [{...attack,target:'bow',ignore:0}])
  fixed('sole','前排让出一条直线',[[0,0]],[[0,.60,1.20],[2,1.42,-.70]],
    [{...attack,target:'bow',ignore:0}])
  const row=(n,x,gap,z,k=0)=>Array.from({length:n},(_,j)=>[k,x,z+(j-(n-1)/2)*gap])
  const dense=(key,gap,stagger,group)=>{
    const line=sign=>[...row(4,sign*1.48,gap,0),...row(4,sign*2.57,gap,sign*stagger,1)]
    fixed(key,'双排间距 '+gap+' m · 错列 '+stagger+' m',line(-1),line(1),[attack],[attack],200,group)
  }
  dense('tight',.94,0)
  dense('stagger',.94,.47)
  dense('interval',1.34,.67)
  // Additional predeclared probes. No feedback from any scored run.
  const keep='第五轮保留'
  for(const [i,d] of [.92,1.19,1.37,1.53,1.75,1.89,2.08,2.34,2.56].entries()){
    for(const role of [0,1])fixed('reach'+role+'_'+i,'枪距 '+d+' m · '+(role?'无盾':'正盾'),
      [[1,0]],[[role,d]],[pike],[],24,keep)
  }
  for(const [i,z] of [-.6,-.3,0,.3,.6,.9].entries())
    fixed('staff'+i,'后排横移 '+z+' m',[[1,0],[2,-2.23,z]],[[1,1.16]],[pike],[],25,keep)
  for(const [i,a] of [-1.16,-.78,-.36,.36,.78,1.16].entries())
    fixed('plate'+i,'盾面偏角 '+Math.round(a*180/Math.PI)+'°',[[0,0]],[[0,1.37,0,a]],[attack],[],30,keep)
  for(const [i,g] of [.98,1.18,1.32].entries()){
    dense('packed'+i,g,0,keep)
    dense('shifted'+i,g,g/2,keep)
  }
}
