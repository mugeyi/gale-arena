import {cases,catalog} from '../cases.js'
export function append(trials){
  const add=(key,title,input,group='第六轮专项')=>{
    if(trials[key])throw Error(key)
    trials[key]={key,title,input,group}
  }
  for(const key of ['bow','screen','offlane','arrowSwap','rush','bowMove','bowMove2','forward','volley','rider','kite','faceAway',
    'great','prep','sabre','riderBlade','charge','point','trot','opposed','checked','loose','compact2','double','rear','wall','passage']){
    add(key,catalog[key]?.name??({arrowSwap:'近敌截箭',offlane:'友军让开',forward:'长射程',rider:'弓骑定射',faceAway:'背向起步'})[key],cases[key],'既有弓骑场景')
  }
  add('abort','中途撤射',cases.cancel)
  const attack={group:'*',mode:'attack'},bow={...attack,group:'bow'},go=(x,z=0)=>({group:'*',mode:'move',at:[x,z],face:0})
  const fixed=(k,label,red,blue,off=[attack],def=[],ticks=45,options={})=>{
    const input=structuredClone(cases.bow)
    Object.assign(input,{red,blue,ticks,seed:options.seed??17})
    input.rules[0].rules.splice(1,1,...off)
    input.rules[1].rules.push(...def)
    add(k,label,input,options.group)
  }
  const shoot=(k,title,blue,d=7.2,def=[],seed=17)=>fixed(k,title,[[2,0]],blue??[[1,d]],[bow],def,46,{seed})
  shoot('bare','步弓对无盾',null)
  shoot('flank','步弓射侧面',[[0,7.2,0,Math.PI/2]])
  shoot('intercept','前排拦下远箭',[[0,4],[2,7.2]])
  const arch=[{...bow,target:'bow',ignore:0}]
  fixed('cover','指定射后排',[[2,0]],[[0,4],[2,7.2]],arch)
  fixed('openAir','敌前排让出箭路',[[2,0]],[[0,4,1.5],[2,7.2]],arch)
  fixed('arcHigh','长箭越过前排',[[0,8.5],[2,0]],[[1,17]],[bow],[],40,{seed:5})
  fixed('mountCover','友骑截箭',[[2,0],[3,3.6]],[[1,7.2]],[bow])
  fixed('tall','直射骑手',[[2,0]],[[3,8]],[bow])
  fixed('horseGate','战马侧身挡箭',[[2,0]],[[2,8],[3,4,0,Math.PI/2]],arch)
  const seven=Array.from({length:7},(_,i)=>[2,0,i-3])
  fixed('unseat','齐射 · 马倒人起',seven,[[2,8],[3,4,0,Math.PI/2]],arch,[],65)
  fixed('looseHorse','齐射 · 人亡马离',seven,[[3,8]],[bow],[],45)
  add('rideThrough','对冲 · 换剑与落马',{...cases.opposed,ticks:175})
  fixed('posthumous','箭离弦后射手阵亡',[[2,0,0,0,{hp:1}]],[[0,0,1.5,Math.PI/2,{ready:11}],[2,8]],arch,[{...attack,group:'guard'}])
  fixed('shift','瞄准末段横移',[[2,0,0,0,{ready:7}]],[[1,6,0,-Math.PI/2]],[bow],[{...go(-6,-12),after:1}],45,{seed:5})
  fixed('hurt','满弓受到侧击',[[2,0]],[[0,0,1.5,Math.PI/2,{ready:6}],[2,8]],arch,[{...attack,group:'guard'}])
  fixed('tradeAir','双方同时放箭',[[2,-4,0,0,{hp:1}]],[[2,4,0,0,{hp:1}]],[bow],[bow])
  const kite={group:'rider',mode:'kite',range:9}
  const pass=(k,label,side,angle,speed,d=9,seed=17,group)=>{
    const a=angle*side,x=speed*Math.cos(a),z=speed*Math.sin(a)
    fixed(k,label,[[4,0,0,a,{look:0,oldLook:0,speed,vx:x,vz:z}]],[[1,d]],
      [kite],[],38,{seed,group})
  }
  pass('rideLeft','骑射 · 正侧角',-1,1.55,6)
  fixed('rideRight','骑射 · 负侧角',[[4,-27,12,0,{ready:999}],[4,0,0,1.55,{look:0,oldLook:0,speed:6,vx:.125,vz:6}]],[[1,9]],[kite],[],38)
  pass('rideRear','快速转向后射',1,1.57,7.45,6)
  pass('rideSlow','慢行侧射',-1,1.55,2)
  const hold=gap=>[{group:'pike',mode:'hold',cols:3,at:[0,0],gap,leash:0}]
  const ready={speed:7.6,vx:7.6,run:10,level:11,straight:10}
  const line=(x=0,gap=1.2)=>[[1,x,gap],[1,x],[1,x,-gap]]
  for(const [k,x,z] of [['earlyWall',-4.1,0],['setWall',-8,0],['between',-8,.58]]){
    fixed(k,'迎骑 '+(-x)+' m · 横偏 '+z+' m',[[3,x,z,0,ready]],line(),[attack],hold(1.2),43)
  }
  fixed('horseAlly','冲锋前方有友军',[[0,-1.62],[3,-7.8,0,0,ready]],[[1,0]],[{...attack,group:'lance'}],[],38)
  fixed('chase','高速追逐同向骑手',[[3,-4,0,0,ready]],[[4,0,0,Math.PI,{speed:7,vx:7}]],undefined,[go(-25)],62)
  fixed('beyond','骑枪指向后排',[[3,-8,0,0,ready]],[[0,-1.3],[2,0]],[{...attack,target:'bow',ignore:0}],[],44)
  fixed('pell','主动刺无盾',[[3,0]],[[1,2.95]])
  fixed('squeeze','枪骑近身拔剑',[[3,0]],[[1,1.54]],[attack],[],135)
  fixed('horseSword','弓骑近身拔剑',[[4,0]],[[1,1.54]],[attack],[],135)
  for(const [name,side] of [['right',1],['left',-1]]){
    fixed('sabre'+name,'骑剑横越 · '+(side>0?'右':'左'),[[3,0,0,0,{kit:1}]],[[1,1.52,-.18*side,-side*Math.PI/2,{speed:2.6,vz:side*2.6}]],
      [attack],[go(-1.52,-12*side)],25)
  }
  fixed('split','后排错位见缝',[[3,-14]],[[1,-1.1,1],[1,-1.1,-1],...line()],undefined,
    [{group:'pike',mode:'attack'}],83)
  const group=(k,n,x,z,space=1.7)=>Array.from({length:n},(_,i)=>[k,x,z+space*i])
  const force=sign=>[...group(0,3,sign*4,-6),...group(1,4,sign*3.9,1,1.1),...group(2,4,sign*7,-5),
    ...group(3,3,sign*19,1,1.8),...group(4,2,sign*12,-9,2.5)]
  fixed('battle','五兵种混战 · 32 人',force(-1),force(1),[kite,attack],[kite,attack],360)
  const sample='第六轮保留'
  const depth=structuredClone(cases.compact2)
  depth.red[0][1]=-1.48
  depth.rules[0].rules.pop()
  depth.ticks=16
  add('depthRide','双排对静止马',depth)
  const held=structuredClone(depth)
  held.ticks=25
  for(const row of held.blue)row[4]={ready:10}
  add('depthSet','稳阵后双排对马',held)
  for(const [i,z] of [-.34,0,.34].entries()){
    const x=structuredClone(held)
    x.red[0][2]=z
    x.blue[1][2]=.45
    add('depthSlot'+i,'前排错位对马 '+z+' m',x)
  }
  for(const [i,d] of [4,6,8,10].entries())for(const seed of [7,23,87,185])
    fixed('evade'+i+'_'+seed,'横移 '+d+' m · '+seed,[[2,0,0,0,{ready:7}]],[[1,d,0,-Math.PI/2]],
      [bow],[{...go(-d,-12),after:1}],40,{seed,group:sample})
  for(const [i,d] of [4,8,12,16,20].entries())for(const [j,seed] of [3,41,127,509].entries()){
    fixed('distance'+i+'_'+j,'步弓 '+d+' m · '+seed,[[2,0]],[[1,d]],[bow],[],42,{seed,group:sample})
    if(i<4)pass('ride'+i+'_'+j,'骑射 '+d+' m · '+seed,-1,1.45,6,d,seed,sample)
  }
  for(const [i,z] of [-.9,-.5,-.23,0,.23,.5,.9].entries())for(const [j,g] of [1.08,1.38].entries()){
    fixed('guard'+i+'_'+j,'迎击横偏 '+z+' · 间距 '+g,[[3,-20,z]],line(0,g),[attack],hold(g),97,{group:sample})
  }
  const extra={group:'追加检查'}
  for(const [i,d] of [13.2,18.6,25.3].entries())for(const [j,z] of [-1.86,-.62,.62,1.86].entries())
    fixed('outside'+i+'_'+j,'边缘迎击 '+d+' m · '+z,[[3,-d,z]],line(),[attack],hold(1.2),105,extra)
  for(const [i,d] of [5,9,13].entries())for(const seed of [11,31,143,997]){
    const start=7
    fixed('duck'+i+'_'+seed,'临时反向 '+d+' m · '+seed,[[2,0,0,0,{ready:start}]],[[1,d,0,Math.PI/2]],
      [bow],[{...go(-d,13),after:1}],42,{...extra,seed})
  }
}
