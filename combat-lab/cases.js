import { init } from '../sim.js'
const attack = group => ({group,mode:'attack'})
const move = (group,x,z=0,face=0) => ({group,mode:'move',at:[x,z],face})
const policy = rules => ({name:'定点诊断',rules:[move('lord',-52),...rules]})
const deployments=(defs)=>[0,1,2,3,4].map(k=>defs.filter(v=>v[0]===k).length)
// Units in roster order, in world coordinates. Columns are role,x,z,local yaw (rad),initial overrides.
function duel(red,blue,rules=[attack('*')],def=[],ticks=20,seed=17) {
  return {seed,red,blue,rules:[policy(rules),policy(def)],ticks}
}
const shield = (d,angle=0)=>[[0,d,0,angle]]
const stand = (k,d)=>[[k,d]]
const field = (k,d)=>duel(stand(k,0),shield(d))
const bow = (d,extra=[],seed=17)=>duel([...extra,[2,0]],shield(d),[attack('bow')],[],32,seed)
const charge = (gap=1.2,depth=1,reverse=false,defend=true,run=25)=>{
  const line=[]
  for(let i=0;i<depth;i++)for(let z of [gap,0,-gap])line.push([1,i*gap,z,reverse?Math.PI:0])
  return duel([[3,-run]],line,undefined,defend?[{group:'pike',mode:'hold',cols:3,at:[0,0],gap,leash:0}]:[],115)
}
const chase=(d,leave)=>duel(stand(0,0),[[0,d,0,Math.PI]],undefined,leave?[move('guard',-12)]:[])
const pressured=(k)=>duel([[k,0]],shield(k===2?1.28:1.54),undefined,[],130)
const row=(k,n,x,spacing=1.15)=>Array.from({length:n},(_,i)=>[k,x,(i-(n-1)/2)*spacing])
const fight=[attack('*')]
export const cases = {
  trio:duel(row(0,3,0),row(1,3,2.35),fight,fight,114),
  ranks:duel(row(0,5,0),row(1,5,2.35),fight,fight,114),
  twoRows:duel(row(0,5,0),[...row(1,3,2),...row(1,3,3)],fight,fight,110),
  volley:duel(row(2,5,-9),row(0,5,0),fight,[],95),
  passage:duel(row(3,3,-25,2.4),row(0,3,0,2.4),fight,fight,132),
  wall:duel(row(3,3,-25,2.4),row(1,5,0,1),fight,
    [{group:'pike',mode:'hold',cols:5,at:[0,0],gap:1,leash:0}],118),
  front:field(0,1.55),side:duel([[0,0]],shield(1.55,Math.PI/2)),back:chase(1.55,false),
  trading:duel([[0,0]],shield(1.55),undefined,[attack('*')],60),
  variants:duel([[0,0]],shield(1.23),undefined,[],238),
  closePike:field(1,1),farPike:field(1,2.65),
  shaft:duel([[0,1.16],[1,0]],shield(2.35),[attack('pike')]),
  clear:duel([[0,1.16,4],[1,0]],shield(2.35),[attack('pike')]),
  staff:duel([[1,0]],[[1,1.28]],undefined,[attack('*')],75),
  retreat:chase(1.55,true),within:chase(1.22,true),
  bow:bow(7.2),screen:bow(7.2,[[0,3.6]]),offlane:bow(7.2,[[0,3.6,4]]),
  cancel:duel([[2,0]],shield(7.2),[{...attack('bow'),until:0.5},move('bow',-10)],[],28),
  rush:duel([[2,0]],[[0,2.08]],undefined,[attack('*')],96),
  great:pressured(2),sabre:pressured(3),riderBlade:pressured(4),
  point:field(3,2.95),trot:duel([[3,-10]],shield(0),undefined,[],80),
  charge:duel([[3,-25]],shield(0),undefined,[],115),
  checked:charge(),loose:charge(3),double:charge(1.2,2),
  compact:charge(1),compact2:charge(1,2),
  depth:duel([[1,0,1],[1,0,0],[1,0,-1],[1,-1,1],[1,-1,0],[1,-1,-1]],shield(1.4),
    [{group:'pike',mode:'hold',cols:3,at:[0,0],gap:1,leash:0}],[],20),
  through:duel([[1,0]],[[0,1.04],[2,2.35]],[{...attack('pike'),target:'bow',ignore:0}]),
  nearest:duel([[1,0]],[[0,1.04],[2,2.35]],[{...attack('pike'),target:'bow'}]),
  prep:duel([[2,0]],shield(1.28),[{...attack('bow'),kitPolicy:'preferPrimary'}],[],70),
  arrowSwap:duel([[2,0]],[[0,6.15],[2,7.2]],[{...attack('bow'),target:'bow'}],[],32),
  hitAlly:duel([[0,0]],[[1,1.22]],undefined,[],22),
  dual:duel([[0,0]],[[1,1.22]],undefined,[attack('*')],22),
  repeat:duel([[1,0]],shield(2.17),undefined,[],120),
  bowMove:duel([[2,0]],shield(22.1),undefined,[],48),
  bowMove2:duel([[0,-10],[2,0]],shield(22.1),[attack('bow')],[],48),
  lined:charge(1.2,1,false,false),rear:charge(1.2,1,true,false),
  opposed:duel([[3,-16]],[[3,16]],undefined,[attack('*')],95),
  kite:duel([[4,0]],[[0,11,-1]], [{group:'rider',mode:'kite',range:11}], [move('guard',-11,-10)],95),
  rider:duel([[4,0]],shield(8),undefined,[],35),
  faceAway:duel([[4,0,0,Math.PI]],shield(8),undefined,[],32),
  withdraw:duel([[0,0]],shield(1.55),[move('guard',-7)],[],16),
  forward:duel([[2,0]],shield(20),undefined,[],40),
  mixed:duel([[0,0,-1.2],[0,0,0],[0,0,1.2],[1,-1,0],[2,-4]],[[0,4,-1.2],[0,4,0],[0,4,1.2],[1,5,0],[2,8]],undefined,[attack('*')],130),
  // Branch probes begin from a deliberately supplied state, not a claim of natural reachability.
  turned:duel([[0,0,0,Math.PI,{wind:1,pre:6,animEnd:1,aim:2,ready:38}]],shield(1.22),undefined,[],1),
  straight:duel([[0,0,0,0,{wind:1,pre:6,animEnd:1,aim:2,ready:38}]],shield(1.22),undefined,[],1),
}
export function create(s) {
  if(s==='full')return init(17)
  const c=typeof s==='string'?cases[s]:s
  const b=init(c.seed,...c.rules,deployments(c.red),deployments(c.blue))
  for(const u of b.units) if(u.k<5){
    const [k,x,z=0,a=0,options]=[c.red,c.blue][u.team][u.idx]
    if(u.k!==k)throw Error('Role order')
    Object.assign(u,{x,z,a},options)
  }
  return b
}


export const names = ['刀盾兵','长枪兵','弓箭兵','枪骑兵','弓骑兵','主帅']
// label, focus step, observer, counterpart, default lens
export const groups = {
  '骑剑校准': {
    sabre:['骑剑 · 新旧三式', 84.265625,0,2,'high'],
    riderBlade:['弓骑换剑',38],
  },
  '枪骑与拒马': {
    compact2:['双排拒马 · 密阵',74,0,3,'line'],
    double:['双排拒马 · 疏阵',79,0,3,'line'],
    checked:['单排拒马',74,0,3,'line'],
    loose:['散列迎骑',74,0,3,'line'],
    rear:['背向接骑',74,0,3,'line'],
    charge:['夹枪冲盾',74], point:['低速主动刺',7], trot:['高速短助跑',39],
    opposed:['两骑对冲',56,0,2,'line'],
  },
  '步兵近战': {
    trading:['刀盾互击',6], front:['正面持盾',6], side:['侧面持盾',6], back:['背向持盾',6],
    variants:['刀盾六式',221], dual:['刀盾对长枪',8], staff:['长枪互刺',8],
    closePike:['贴身弱刺',8], farPike:['远端刺盾',8], shaft:['枪杆穿友军',8,1,3,'high'],
    clear:['枪路无阻',8,1,3], through:['越过前敌',8,0,3], nearest:['近敌优先',8],
    within:['留在容差内',6], retreat:['退出刀距',6],
  },
  '开弓与换装': {
    bow:['步弓 · 离弦与收箭',20.5,0,2,'line'], cancel:['改令撤射',11,0,2,'actor'],
    rush:['受击后放箭',15], bowMove:['步弓 18 · 跑停',14,0,2,'actor'],
    bowMove2:['步弓 19 · 跑停',14,1,3,'actor'], kite:['弓骑绕射移动靶',13,0,2,'actor'],
    great:['大剑迎击',35], prep:['主装优先',15], screen:['友军在箭路',18,1,3,'line'],
  },
  '阵列与混战': {
    trio:['三对三',8,1,5,'line'], ranks:['五对五',8,2,8,'line'],
    twoRows:['单排对双排',8,2,7,'line'], depth:['双排集火',8,4,7,'line'],
    volley:['箭阵对盾墙',23,2,8,'line'], passage:['三骑冲阵',58,1,5,'line'],
    wall:['三骑对枪墙',74,1,6,'line'], mixed:['混编遭遇',19,1,7,'line'],
  },
}
export const catalog = Object.fromEntries(Object.values(groups).flatMap(group =>
  Object.entries(group).map(([key,[name,t,id=0,target=2,lens='side']])=>[key,{key,name,t,id,target,lens}])))

// Adjust only the deployment before tick zero. Authored hold targets are left
// in place, so displacing a hold formation will make it restore its stations.
export function setup(key, seed=17, dx=0, dz=0, yaw=0) {
  const input = structuredClone(cases[key])
  if (!catalog[key] || !Number.isInteger(seed) || seed < 1 || seed > 2147483647 ||
    ![dx,dz,yaw].every(Number.isFinite) || Math.abs(dx)>12 || Math.abs(dz)>8 || Math.abs(yaw)>180)
    throw Error('初始参数越界')
  input.seed=seed
  for (const row of input.blue) {
    row[1]+=dx
    row[2]=(row[2]??0)+dz
    if(yaw){
      const a=(row[3]??0)+yaw*Math.PI/180
      row[3]=Math.atan2(Math.sin(a),Math.cos(a))
    }
  }
  for (const [,x,z=0] of input.red) for(const [,a,b] of input.blue)
    if(Math.hypot(a-x,b-z)<.01) throw Error('双方中心重合，请调整站位')
  return input
}
