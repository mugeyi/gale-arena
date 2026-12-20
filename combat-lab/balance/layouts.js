const attack={group:'*',mode:'attack'}
const bow={group:'bow',mode:'attack'},kite={group:'rider',mode:'kite',range:9}
const go=(x,z)=>({group:'*',mode:'move',at:[x,z],face:0})
const policy=a=>({name:'定点诊断',rules:[{...go(-52,0),group:'lord'},...a]})
const row=(k,n,x,gap=1.15,z=0,angle=0,state)=>Array.from({length:n},(_,i)=>[k,x,z+(i-(n-1)/2)*gap,angle,...(state?[{...state}]:[])])
const force=(side,shift,wings=0)=>[
  ...row(0,4,side*4.1,1.2,-2.6),...row(1,4,side*4,1.2,2.6),
  ...row(2,4,side*9,1.2,-2.6+shift),...row(3,2,side*20,2.1,2.6+wings),...row(4,2,side*13,2.4,-9)]
const hold=(k,cols,x,gap=1.2)=>({group:k,mode:'hold',cols,at:[x,0],gap,leash:0})
export const probeIds=['loftLine','archGap','shortAlly','bowRank','scatterRank','lowVolley','focusOrder','weakOrder','drawHit',
  'lastHit','softHit','earlyHeavy','lateHeavy','packed','shiftRow','lane','lineCav','flankCav','braceCav','rushCav','slantBow','allFive','wingFive']
export function addCases(trials){
  function put(key,title,input,group='第七轮专项'){
    if(trials[key])throw Error('duplicate '+key)
    trials[key]={key,title,input,group}
  }
  function add(key,title,red,blue,off=[attack],def=[],ticks=85,seed=17){
    put(key,title,{red,blue,rules:[policy(off),policy(def)],ticks,seed})
  }
  const copy=(key,title,k,ticks,edit=()=>{})=>{
    const input=structuredClone(trials[k].input)
    input.ticks=ticks
    edit(input)
    put(key,title,input)
  }
  for(const [k,z,d] of [['loftLine',0,12],['archGap',1.4,12],['shortAlly',0,5]]){
    add(k,k==='loftLine'?'越过友军 · 12 m':k==='archGap'?'友军让开 · 12 m':'短射受阻 · 5 m',
      [[0,d*.48,z],[2,0]],[[1,d]],[bow],[],38,5)
  }
  for(const [k,shift] of [['bowRank',0],['scatterRank',.7]]){
    add(k,shift?'盾后错列射击':'盾后齐射',[...row(0,5,5,1.4),...row(2,5,0,1.4,shift)],row(1,5,12,1.4),[bow],[],198)
  }
  const volley=row(2,8,0,.91)
  const marks=[[1,8,0,0,{hp:25}],[1,10,-1.8],[1,10,1.8]]
  add('lowVolley','八弓集射残血目标',volley,marks,[bow],[],42)
  add('focusOrder','八弓指定枪兵',volley,marks,[{...bow,target:'pike'}],[],158)
  add('weakOrder','明确点杀弱者',volley,marks,[{...bow,target:'weak'}],[],42)
  copy('drawHit','拉弓中受击','hurt',79)
  copy('lastHit','离弦同一步受击','hurt',49,c=>{c.blue[0][4].ready+=2})
  copy('softHit','接盾轻伤','duel',49,c=>{c.red[0]=[0,0,0,0,{ready:4}]})
  for(const [k,t] of [['earlyHeavy',73],['lateHeavy',66],['bothHeavy',64]]){
    add(k,({earlyHeavy:'重击打断准备',lateHeavy:'重击遇已锁向动作',bothHeavy:'冲锋与刺击同一步'})[k],
      [[1,-1.75,-1.5,0,{ready:999}],[3,-25]],[[1,0,0,0,{ready:t}]], [{...attack,group:'lance'}],
      [{...attack,group:'pike',target:'pike',ignore:0}],110)
  }
  for(const [k,offset,gap] of [['packed',0,1.14],['shiftRow',.57,1.14],['lane',.74,1.48]]){
    const pair=s=>[...row(0,4,s*2,gap),...row(1,4,s*3.1,gap,-s*offset)]
    add(k,k==='packed'?'枪盾重叠纵列':k==='shiftRow'?'枪盾交错半格':'加宽并交错',pair(-1),pair(1),[attack],[attack],360)
  }
  for(const [k,role,yaw,run] of [['lineCav',0,0,25],['flankCav',0,Math.PI/2,25],['braceCav',1,0,25],['rushCav',0,0,7]]){
    const defence=role?[hold('pike',5,0)]:[]
    add(k,({lineCav:'冲锋正面盾墙',flankCav:'冲锋侧向盾墙',braceCav:'冲锋稳固枪阵',rushCav:'短距启动对盾墙'})[k],
      row(3,3,-run,2.4),row(role,5,0,1.2,0,yaw),[attack],defence,212)
  }
  copy('slantBow','临时横移与预判','shift',40)
  const brake=crossing(false).find(x=>x.d===6)
  put('stopBow','离弦时急停',stopping(brake).input)
  for(const [k,shift,wings] of [['allFive',0,0],['wingFive',-3.7,4.2]]){
    add(k,k==='allFive'?'五兵种 · 直列接战':'五兵种 · 弓偏列与翼骑',force(-1,shift,wings),force(1,0),[kite,attack],[kite,attack],520)
  }
}

// Validation layouts are generated independently of outcomes. Reserve a
// separate seed set and changes to depth, side and incoming angle.
export function grid(trials,held){
  const seeds=held?[71,211,647]:[17,43,131]
  const groups=['battle','allFive','wingFive','packed','shiftRow','lane','bowRank','scatterRank','focusOrder','lineCav','flankCav','braceCav','rushCav']
  return groups.flatMap((key,j)=>seeds.map((seed,i)=>{
    const input=structuredClone(trials[key].input)
    input.seed=seed
    const depth=(held?[.85,1.35,.55]:[0,.35,.65])[i]
    const lateral=(held?[-.34,.59,-.71]:[0,.22,-.46])[i]
    for(const r of input.red){
      r[1]-=depth
      r[2]=(r[2]??0)+lateral
    }
    if(j<3)input.ticks=held?760:520
    return {key,seed,input,depth,lateral,held}
  }))
}
export function crossing(held){
  const out=[]
  for(const d of (held?[5,9,13]:[4,6,8,10]))for(const seed of (held?[11,31,143,997]:[7,23,87,185])){
    const sign=held?1:-1
    out.push({key:'transverse',seed,held,d,input:{red:[[2,0,0,0,{ready:7}]],blue:[[1,d,0,sign*Math.PI/2]],seed,ticks:42,
      rules:[policy([bow]),policy([{...go(-d,sign*(held?13:12)),after:1}])]}})
  }
  return out
}

export function stopping(entry){
  const {d,held}=entry,sign=held?1:-1
  const input=structuredClone(entry.input)
  input.blue[0][2]=sign*2.4
  input.rules[1].rules[1]={...go(-d,sign*14),until:1}
  return {...entry,key:'stop',input}
}
