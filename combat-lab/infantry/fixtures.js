import {cases,catalog} from '../cases.js'
import {build} from '../timeline.js'

export const clipId=(u,w)=>u.k===0?1+(u.idx+Math.floor(w/43))%6:7+(u.idx+Math.floor(w/48))%3
const attack={group:'*',mode:'attack'}
const move=(x,z)=>({group:'*',mode:'move',at:[x,z],face:0})
function duel(red,blue,def=[],ticks=20,off=[attack]) {
  const input=structuredClone(cases.front)
  input.red=red
  input.blue=blue
  input.rules[0].rules.splice(1,1,...off)
  input.rules[1].rules.push(...def)
  input.ticks=ticks
  return input
}
const pair=(k,d,v=0,yaw=0)=>duel([[k,0]],[[v,d,0,yaw]])
const turn=(k,d,side,speed)=>duel([[k,0]],[[1,d,-side*.25,-side*Math.PI/2,{speed,vz:side*speed}]],[move(-d,-side*10)])
const slope=(x,z,direction=1)=>duel([[1,x,z,direction<0?Math.PI:0]],[[0,x+direction*2.35,z,direction<0?Math.PI:0]])
const flank=(zs,d=.94)=>duel([[0,0],...zs.map(s=>[1,.45,s*d])],[[0,1.32]],[],238,[{group:'guard',mode:'attack'}])
const slot=(z)=>duel([[0,1.16,z],[1,0]],[[0,2.35]],[],20,[{group:'pike',mode:'attack'}])
const fatal=[0,0,{hp:10}]
const suite={}
function add(group,key,title,input){
  suite[key]={key,title,input,group}
}
for(const key of ['front','side','back','trading','variants','retreat','within','dual','staff','closePike','repeat',
  'farPike','shaft','clear','through','nearest','depth','trio','ranks','twoRows','mixed']){
  add('既有输入',key,catalog[key]?.name??'长枪三式',cases[key])
}
const test=(key,title,input)=>add('专项对照',key,title,input)
test('fatal','互击 · 同步阵亡',duel([[0,0,...fatal]],[[0,1.28,...fatal]],[attack]))
test('left','左侧有友军',flank([-1]))
test('right','右侧有友军',flank([1]))
test('both','两侧夹列',flank([-1,1]))
test('room','侧方空旷',flank([-1,1],3))
test('opening','前排错位留槽',slot(.86))
test('walk','刀盾跨步接近',duel([[0,-1.6]],[[1,1.49]],[],40))
test('advance','长枪跨步接近',duel([[1,-1.9]],[[0,2.5]],[],40))
test('cross','刀前横穿',turn(0,1.26,1,2.5))
test('slow','刀前起步',turn(0,1.26,1,0))
test('crossPike','枪前横穿',turn(1,2.26,1,2.5))
test('up','仰刺 · 上坡',slope(41,10))
test('down','俯刺 · 下坡',slope(43.35,10,-1))
test('short','贴身对枪',pair(1,1.05,1))
test('middle','中距对枪',pair(1,2.10,1))
test('far','远端对枪',pair(1,2.65,1))
test('swordBody','无盾近身',pair(0,1.23,1))
test('leftShield','盾面左转',pair(0,1.31,0,.9))
test('rightShield','盾面右转',pair(0,1.31,0,-.9))
test('pointSide','长枪刺侧面',pair(1,2.34,0,Math.PI/2))
test('pointBack','长枪刺背面',pair(1,2.34,0,Math.PI))
test('cancel','前摇中途改令',duel([[0,0,0,0,{ready:7}]],[[0,1.28]],[],20,[{...attack,until:.5},move(-7,0)]))
test('lost','同伴先击倒目标',duel([[0,.92,-.36],[1,0,.34]],[[0,2.22,...fatal]]))
add('探索输入','edgeC','横穿 · 2.47 米',turn(1,2.47,1,2.5))
add('探索输入','edgeB','横穿 · 2.60 米',turn(1,2.60,1,2.5))
const kept=(key,title,input)=>add('保留输入',key,title,input)
kept('otherWay','反向横穿刀前',turn(0,1.38,-1,2.2))
kept('stepLeft','反向横穿枪前',turn(1,2.39,-1,2.5))
kept('low','下坡刺击',slope(-29,10))
kept('nearLeft','左槽边缘',slot(-.56))
kept('nearRight','右槽边缘',slot(.56))
kept('halfTurn','斜向盾',pair(1,2.51,0,-.66))
kept('sidestep','斜向背盾',pair(0,1.46,0,2.1))
kept('newGap','窄阵再测',flank([-1,1],1.09))
kept('foot','刀盾接近步弓',pair(0,1.43,2))
kept('target','长枪接近步弓',pair(1,2.44,2))
kept('line','两名错列前排',duel([[0,1.15,-.6],[0,1.15,.6],[1,0]],[[1,2.29]],[],20,[{group:'pike',mode:'attack'}]))
kept('march','刀盾迎向移动枪兵',duel([[0,-1]],[[1,1.91]],[move(9,0)],45))
export {suite}
// Independent observational controls for the same straight sword. Leave
// the commander at the real spawn, with his normal horse and orders.
export const commandCases={}
for(const fall of [false,true]){
  const c=duel([],[[1,fall?-49.42:-50.12]],fall?[{group:'pike',mode:'attack',until:5.5}]:[],fall?230:96)
  c.rules[0].rules=[...(fall?[{...c.rules[0].rules[0],until:6}]:[]),{group:'lord',mode:'attack'}]
  commandCases[fall?'dismounted':'mounted']=c
}

// Roster indices are team-relative. A swapped deployment rotates positions
// through pi and exchanges identical team-local orders, even on the slopes.
export function mirror(input){
  const flip=rows=>structuredClone(rows).map(([k,x,z=0,...tail])=>{
    const state=tail[1]
    if(state?.vz)state.vz*=-1
    return [k,-x,-z,...tail]
  })
  return {...input,red:flip(input.blue),blue:flip(input.red),rules:[...input.rules].reverse()}
}
export function opportunities(run){
  const roster=run.tape.seek(0).units
  return run.log.filter(r=>/^(strike|brace|miss$|cancel$)/.test(r.kind)&&roster[r.id].k<=1&&roster[r.target]?.k<=2)
}
export function windowOf(run,row){
  const {tick:w,id,target,kind,damage}=row
  const frames=[]
  for(let t=w-3;t<=w+1;t++){
    if(t<0||t>run.last)throw Error('incomplete action window '+w)
    const units=run.tape.seek(t).units
    frames.push(units.map(({id,idx,team,sign,k,x,z,a,dead,animEnd,hp,aim,wind,braced})=>
      ({id,idx,team,sign,k,x,z,a,dead,animEnd,hp,aim,wind,braced})))
  }
  const u=frames[3][id],v=frames[3][target]
  const invalid=kind==='cancel'?'cancel':v.dead&&v.dead<w?'dead':null
  if(!invalid&&(frames[2][id].wind!==1||frames[2][id].aim!==target||u.animEnd!==w))
    throw Error('unsupported attempt '+w+' / '+id)
  const code=invalid??(kind==='miss'?'miss':kind.endsWith('-block')?'shield':'body')
  return {frames,id,target,w,clip:clipId(u,w),invalid,
    A:{code,kind,damage,t:0,who:target},distance:Math.hypot(u.x-v.x,u.z-v.z)}
}
export const encounter=input=>{
  const run=build(input)
  return {run,windows:opportunities(run).map(r=>windowOf(run,r))}
}
export function commandRun(key){
  const run=build(commandCases[key])
  const windows=run.log.filter(e=>e.id===0&&e.damage).map(e=>({
    ...windowOf(run,e),clip:0,commander:true
  }))
  return {run,windows}
}
