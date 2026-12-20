import {scan} from './sweep.js'
import {quant} from '../infantry/geometry.js'

const ladder=['time','lock','sweep','guard','near','choice']
export const variants=Object.fromEntries(['A','T','L','B','G','N','V'].map((code,i)=>
  [code,{...Object.fromEntries(ladder.map((key,j)=>[key,j<i])),lift:i>=4}]))
variants.predict={...variants.V,predict:true}
variants.quick={...variants.V,pikeDelay:1}
variants.slow={...variants.V,pikeDelay:8,swordDelay:6}
variants.commit={...variants.V,lead:5}
variants.raw={...variants.V,pull:0}
variants.half={...variants.V,pull:.30}
for(const [name,factor] of Object.entries({fast:'time',turn:'lock',open:'guard',long:'near',plain:'choice',idle:'lift'}))
  variants[name]={...variants.V,[factor]:false}

export const labels={A:'现行判定',T:'延后判定',L:'锁定朝向',B:'武器扫掠',G:'动态盾面',N:'短握长枪',
  V:'组合规则',fast:'原前摇',turn:'允许追转',open:'扇区盾防',long:'只用长刺',plain:'固定轮换',idle:'待机盾位',
  predict:'按接近速度选握法',quick:'长枪提早两步',slow:'双倍准备时间',commit:'提前两步锁向',raw:'原长刺位置',half:'少收枪 35 cm'}
const gap=(u,v)=>Math.hypot(u.x-v.x,u.z-v.z)
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a))
const message=(b,u,code,extra={})=>{
  const {target,start,end,mode,clip,axis}=u.stroke
  b.notes.push({tick:b.tick,id:u.id,target,start,end,mode,clip,axis,code,...extra})
}
function narrow(u,live){
  const c=u.sign*Math.cos(u.before),s=u.sign*Math.sin(u.before)
  return live.some(v=>{
    if(v===u||v.team!==u.team)return false
    const x=v.x-u.x,z=v.z-u.z
    return Math.abs(x*c+z*s)<.90&&Math.abs(z*c-x*s)<1.10
  })
}
export function begin(b,u,v,live){
  if(u.k>1||v.k>2){delete u.stroke;return}
  const opt=b.trial
  // Keep clip choice stable under a pure timing change.
  const cycle=u.k===1?48:43
  const i=u.idx+Math.floor(u.animEnd/cycle)
  const d=gap(u,v)
  let clip=u.k===1?7+i%3:1+i%6
  let mode='instant',predicted=d
  if(opt.sweep){
    if(u.k===1){
      if(opt.predict&&d>0){
        // Last completed step. Neither side has published this step's vx/vz.
        const closing=w=>((w.vx??0)*(v.x-u.x)+(w.vz??0)*(v.z-u.z))/d
        predicted=d-.10*closing(u)+.30*closing(v)
      }
      mode=opt.near&&predicted<1.93?'short':'long'
    }else{
      // Exclude 02's discontinuous overhead from live contact.
      if(clip===2)clip=3
      mode=clip===6?'press':'cut'
      if(opt.choice){
        if(d<=1.09){clip=6;mode='press'}
        else if(u.parry?.from===v.id&&b.tick-u.parry.tick<=48){clip=1;mode='counter'}
        else if(narrow(u,live)){clip=4;mode='compact'}
        else if(clip===6){clip=5;mode='cut'}
      }
    }
  }
  delete u.parry
  const originalPre=u.pre
  if(opt.time){
    const delay=u.k===1?(opt.pikeDelay??3):(opt.swordDelay??3)
    u.wind+=delay
    u.pre=u.wind
    u.animEnd+=delay
  }
  u.stroke={start:b.tick,end:u.animEnd,target:v.id,clip,mode,axis:null,done:false,originalPre}
  if(mode==='long')u.stroke.pull=opt.pull??.65
  message(b,u,'start',{distance:quant(d),predicted:quant(predicted),ready:u.ready})
}

function weight(s,h){
  if(s.mode==='short')return .8
  if(s.mode==='press')return .5
  // A narrow-phase solver tolerance is not a damage category.
  if(h.initial)return .5
  if(h.edge){
    if(['flat','slow','slide'].includes(h.edge.type))return .5
    if(h.edge.type==='uncertain')return .75
  }
  return s.mode==='compact'||s.mode==='counter'?.8:1
}
function check(b,u,v,live,shield){
  const s=u.stroke,d=gap(u,v)
  let hit
  if(!b.trial.sweep){
    if(b.tick<s.end)return null
    const angle=wrap(Math.atan2((v.z-u.z)*u.sign||0,(v.x-u.x)*u.sign||0)-u.a)
    const code=Math.abs(angle)>.77?'angle':d>(u.k===1?2.65:1.55)+.17?'range':'body'
    hit={code,t:b.tick,who:v.id}
  }else{
    if(b.tick<=s.end-3)return null
    hit=scan(b,u,live)
    if(!hit&&b.tick<s.end)return null
    hit??=s.barrier??s.passive??{code:'miss'}
  }
  s.done=true
  const details={hit,distance:quant(d)}
  if(!['shield','body'].includes(hit.code)){
    message(b,u,hit.code,details)
    return null
  }
  const block=b.trial.guard?hit.code==='shield':shield(v,u.x,u.z)
  const factor=weight(s,hit)
  message(b,u,block?'shield':'body',{...details,block,factor})
  return {v,block,factor}
}

export function resolve(b,live,shield){
  const verdicts=new Map()
  // Publish all cancellations and axes before sampling any defender.
  for(const u of live){
    const s=u.stroke
    if(!s||s.end<b.tick)continue
    verdicts.set(u.id,null)
    if(!u.wind){
      if(!s.done)message(b,u,'cancel')
      s.cancelled=s.done=true
      continue
    }
    --u.wind
    if(s.done)continue
    if(!b.units[s.target].hp){
      s.done=true
      message(b,u,'lost')
      continue
    }
    if(b.tick===s.end-(b.trial.lead??3)&&b.trial.lock){
      s.axis=u.a
      message(b,u,'lock')
    }
  }
  for(const id of verdicts.keys()){
    const u=b.units[id],s=u.stroke
    if(!s.done)verdicts.set(id,check(b,u,b.units[s.target],live,shield))
  }
  return verdicts
}
export function after(b,live,verdicts){
  for(const u of live){
    const hit=verdicts.get(u.id)
    if(hit?.block&&hit.v.hp&&b.trial.guard)hit.v.parry={from:u.id,tick:b.tick}
    if(!u.hp&&u.stroke&&!u.stroke.done){
      u.stroke.done=true
      message(b,u,'interrupted')
    }
  }
}
