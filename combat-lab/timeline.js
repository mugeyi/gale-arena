import { create } from './cases.js'
import { recording } from '../replay.js'
import { stepView, seekView } from '../view-motion.js'
import { step, stats, wrap, clamp, shield, hz } from '../sim.js'
import { changing, equipped, profile } from '../cavalry.js'

export const speed = u => Math.hypot(u.vx,u.vz)
export const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z)
export const reach = u => profile(u,stats[u.k])[2]
export const direction = u => equipped(u) ? u.a : u.look ?? u.a
export const bearing = (u,v) => wrap(Math.atan2(u.sign*(v.z-u.z)||0,u.sign*(v.x-u.x)||0) - direction(u))
export const shieldAngle = u => u.buckler ? .71 : u.k === 0 ? .31 : null
const verbs = {
  fire:'放箭', arrow:'中箭', charge:'冲锋', checked:'冲锋受制', strike:'攻击', brace:'成阵刺击', cut:'挥剑',
  'draw-sword':'拔剑','draw-bow':'取弓','draw-lance':'取枪','kit-cancel':'换装中止',
  'sword-ready':'剑就绪','lance-ready':'枪就绪','bow-ready':'弓就绪','mount-down':'战马倒地',
  'mount-loose':'战马脱离',unseated:'落马','on-foot':'起身',death:'阵亡',end:'终局',
}
const attacks = /^(strike|cut|charge|brace|checked|fire)/
const strikes = /^(strike|cut|charge|brace|checked|arrow)/
const num = x => x.toFixed(3)
const angle = x => (Math.abs(x)*180/Math.PI).toFixed(1)+'°'

// Read a copy of the preceding public state. Do not invent a precise contact
// point: the current core emits recipients, not a world-space weapon hit.
function reason(prev, b, u, v, arrow) {
  const d = distance(u,v)
  if (arrow) return '落点离原目标中心 '+num(distance(arrow,v))+' m，无存活敌人覆盖落点'
  if (!prev[v.id].hp) return '原目标在本步前已死亡'
  if (changing(u)) return '换装占手'
  const err = bearing(u,v)
  if (Math.abs(err)>.77) return '偏角 '+angle(err)+' 超过 44.1°'
  const limit = reach(u)+.17
  if (d>limit) return '中心距 '+num(d)+' m 超过 '+num(limit)+' m'
  return '没有出手事件，现有字段不足以归因'
}

function ledger(b, prev, due, events, intended) {
  const rows=[]
  const add=(id,target,kind,label,details,damage=0,horse=false,loss=null)=>{
    rows.push({tick:b.tick,id,target,kind,label,details,damage,horse,loss})
  }
  for(const e of events){
    const [,kind,id,target,n,,,horse]=e
    if(kind==='end') continue
    const u=b.units[id], v=b.units[target??-1]
    const verb=verbs[kind]??verbs[kind.split('-')[0]]??kind
    const blocked=kind.endsWith('-block')
    const label=verb+(blocked?' · 盾挡':horse?' · 马伤':'')
    let detail='', loss=null
    if (kind==='fire') {
      const a=b.arrows.find(a=>a.id===id && a.start===b.tick)
      intended.set(id,target)
      detail='释放至第 '+a.end+' 步检查落点，飞行 '+(a.end-a.start)+' 步'
    } else if (strikes.test(kind) && v) {
      const a=kind.startsWith('arrow') ? due.find(a=>a.id===id) : null
      const src=a ? {x:a.sx,z:a.sz} : u
      const from=Math.atan2(v.sign*(src.z-v.z),v.sign*(src.x-v.x))
      const cone=shieldAngle(prev[target])
      const extra=a&&intended.get(id)!==target ? '改中 '+target+' 号。' : ''
      const range=a?'落点距 '+num(distance(v,a))+' m':'中心距 '+num(distance(u,v))+' / '+num(reach(prev[id])+.17)+' m'
      const defense=horse?'坐骑接收，不走盾防':cone==null?'无装备盾':
        '来向 '+angle(wrap(from-v.a))+'，盾半角 '+angle(Math.acos(cone))+(blocked?'，减伤':'，未挡')
      const why=kind.startsWith('checked')?'正面成阵，冲锋受制。':kind.startsWith('brace')?'出枪者正面成阵。':
        kind.startsWith('charge')?'助跑 '+num(e[5])+' m。':e[6]?'贴身扣减 '+e[6]+'。':''
      detail=extra+why+range+'。'+defense
      loss=horse ? prev[target].horse-b.mounts[v.mount].hp : prev[target].hp-v.hp
    }
    add(id,target,kind,label,detail,horse||n||0,!!horse,loss)
  }
  for(const a of due){
    if(!events.some(e=>e[2]===a.id&&e[1].startsWith('arrow'))){
      const v=b.units[intended.get(a.id)]
      if(v)add(a.id,v.id,'miss','箭落空',reason(prev,b,b.units[a.id],v,a))
    }
    intended.delete(a.id)
  }
  for(const u of b.units){
    const old=prev[u.id]
    if(!old.wind || u.wind || events.some(e=>e[2]===u.id&&attacks.test(e[1]))) continue
    const v=b.units[old.aim]
    if(!v)continue
    const cancel=u.cmd?.mode==='move'||(u.cmd?.transit&&[2,4].includes(u.k))
    const interrupted=old.wind>1 && (!u.hp || u.fall===b.tick)
    if(cancel || interrupted)
      add(u.id,v.id,'cancel','出手中止',cancel?'移动或转场令取消起手，原冷却保留':'死亡或落马清除动作')
    else if(old.wind===1) add(u.id,v.id,'miss','出手落空',reason(prev,b,u,v))
  }
  return rows
}

export function build(input) {
  const b=create(input), tape=recording(b), log=[], tails=new Map(), intended=new Map()
  while(!b.result && b.tick<input.ticks){
    const prev=b.units.map(u=>({...u,horse:b.mounts[u.mount]?.hp}))
    const due=b.arrows.filter(a=>a.end===b.tick+1)
    const start=b.events.length
    step(b)
    if(due.length)tails.set(b.tick,due)
    log.push(...ledger(b,prev,due,b.events.slice(start),intended))
    tape.save(b)
  }
  return {input,log,tape,tails,last:b.tick}
}

// Sampling a different camera or time never advances the authoritative tape.
// A second cursor can sample trails without disturbing the visible actor pool.
export function cursor(run){
  let b
  return t=>{
    const end=Math.ceil(clamp(t,0,run.last))
    if(!b||end<b.tick||end>b.tick+6)b=seekView(run.tape,end)
    else while(b.tick<end)stepView(b)
    return b
  }
}

export function display(run,b,t,calibrated) {
  const tails=calibrated && t<b.tick && run.tails.get(b.tick)
  return tails ? {...b,arrows:b.arrows.concat(tails)} : b
}

export function inspect(b,id,target){
  const u=b.units[id],v=b.units[target], d=distance(u,v)
  const end=u.animEnd??-100
  const phase=!u.hp?'阵亡':u.fall&&!u.up?'倒地':changing(u)?'换装':u.wind?u.charge?'夹枪冲锋':'起手':
    end===b.tick?'结算点':u.ready>b.tick?'冷却':u.braced?'成阵':speed(u)>.1?'移动':'戒备'
  return {tick:b.tick,phase,d,speed:speed(u),angle:bearing(u,v),shield:shield(v,u.x,u.z),
    range:reach(u),end,wind:u.wind,remaining:Math.max(0,u.ready-b.tick),seconds:b.tick/hz,
    level:u.level,run:u.run,aim:u.wind?u.aim:u.cmd?.target,charge:!!u.charge&&end>=b.tick}
}
