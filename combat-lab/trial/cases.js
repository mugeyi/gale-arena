import {suite} from '../infantry/fixtures.js'
export {mirror} from '../infantry/fixtures.js'
export const trials={...suite}
const attack={group:'*',mode:'attack'}
const move=(x,z=0)=>({group:'*',mode:'move',at:[x,z],face:0})
function add(key,title,red,blue,ticks=22,def=[],off=[attack],group='第四轮'){
  const input=structuredClone(suite.front.input)
  Object.assign(input,{red,blue,ticks})
  input.rules[0].rules.splice(1,1,...off)
  input.rules[1].rules.push(...def)
  trials[key]={key,title,input,group}
}
function crossing(k,d,speed,side,start){
  return [[1,d,-side*start,-side*Math.PI/2,{speed,vz:side*speed}]]
}
const fight=[attack]
add('crowd','抵盾近战',[[0,0]],[[0,1.02]],128,fight)
add('answer','先接盾再还击',[[0,0,0,0,{ready:12}]],[[0,1.52]],110,fight)
add('expose','错时出剑',[[0,0,0,0,{ready:2}]],[[0,1.55]],26,fight)
add('tie','正面同归',[[1,0,0,0,{hp:6}]],[[1,1.05,0,0,{hp:6}]],24,fight)
add('narrow','贴列接战',[[0,0],[1,.28,.98]],[[0,1.52]],110,fight,[{group:'guard',mode:'attack'}])
add('retire','短握后目标后撤',[[1,0]],[[1,1.15,0,Math.PI]],28,[move(-8)])
add('tip','短握最远端',[[1,0]],[[1,1.91]])
add('threshold','刚过短握分界',[[1,0]],[[1,1.94]])
add('backRow','短握后有友军',[[1,-1],[1,0]],[[0,1.10]])
add('pass','侧向抢过枪尖',[[1,0]],crossing(1,2.06,2.6,-1,.26),24,[move(-2.06,10)])
add('slide','横移脱剑',[[0,0]],crossing(0,1.15,2.6,-1,.23),24,[move(-1.15,10)])
add('late','刚刚锁向时撤令',[[0,0,0,0,{ready:5}]],[[0,1.42]],30,[],[{...attack,until:.5},move(-7)])
add('early','已触盾后撤令',[[0,0,0,0,{ready:4}]],[[0,1.26]],30,[],[{...attack,until:.5},move(-7)])
add('press','剑盾对长枪 · 持续',[[0,0]],[[1,2.40]],360,fight)
add('duel','剑盾对剑盾 · 持续',[[0,0]],[[0,1.50]],420,fight)
add('held','枪线逼退 · 追击',[[1,0]],[[0,1.81,0,Math.PI]],125,[{...move(-8),until:1},attack])
const row=(k,x,z)=>Array.from({length:5},(_,i)=>[k,x,z+(i-2)*1.14])
add('lineFight','两军接近 · 五对五',row(0,-2,0),row(1,2,0),380,fight)
add('lines','枪盾双排 · 十对十',[...row(0,-2,0),...row(1,-3.1,.47)],
  [...row(0,2,0),...row(1,3.1,-.47)],310,fight)

// Separate fixed probes. The generated layout and orders have no dependency
// on any branch's result or animation. Keep them out of parameter selection.
const reserved=(...a)=>add(...a,'新增保留')
for(const k of [0,1])for(const side of [1,-1])for(const i of [0,1,2]){
  const d=[1.09,1.29,1.48][i]+k*.91
  reserved('escape'+k+(side===1?'r':'l')+i,(k?'枪':'剑')+'前横穿 '+d.toFixed(2)+' m '+(side>0?'右':'左'),
    [[k,0]],crossing(k,d,[1.96,2.38,2.55][i],side,.19),26,[move(-d,-side*9)],fight)
}
for(const [i,d] of [1.12,1.58,1.88,1.97,2.24,2.53].entries())
  reserved('grip'+i,'枪距 '+d+' m',[[1,0]],[[1,d]],34,[],fight)
for(const [i,yaw] of [-1.42,-.54,.54,1.42].entries())
  reserved('arc'+i,'持盾转角 '+Math.round(yaw*180/Math.PI)+'°',[[0,0]],[[0,1.48,0,yaw]],23,[],fight)
reserved('outfight','交错阵列',row(0,-1.8,-.31),row(1,2.05,.33),244,fight,fight)
reserved('outrun','撤出再交锋',[[1,-.12]],[[0,1.49,0,Math.PI]],168,[{...move(-9),until:1.5},attack],fight)
