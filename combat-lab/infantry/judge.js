import {shape,possible} from './profiles.js'
import {sweep,sub,dot,quant} from './geometry.js'
export const modes={
  instant:{from:0,to:0},window:{from:-1,to:1},locked:{from:-1,to:1,lock:true},
  early:{from:-3,to:1}
}
export const names={shield:'接盾',body:'中身',ally:'友军阻挡',screen:'前敌阻挡',shaft:'仅触杆',
  retract:'回抽接触',miss:'未接触',dead:'原目标先亡',cancel:'动作取消'}
export const hits=x=>x.code==='body'||x.code==='shield'
const priority={ally:0,screen:1,shield:2,body:3}
const order=(x,y)=>x===y?0:x<y?-1:1
function first(a,b){
  if(!a)return b
  if(!b)return a
  return (a.t-b.t||priority[a.code]-priority[b.code]||a.index-b.index||
    order(a.part,b.part)||order(a.outer,b.outer))<=0?a:b
}
const time=t=>quant(t,65536)
const lin=(x,y,t)=>x+(y-x)*t

// Every source part competes for the same opportunity. An unintended
// recipient stops the path, with no reassignment or speculative damage.
export function interval(win,a,b,forward,initial){
  let best=null,passive=null
  for(let i=0;i<a.receivers.length;i++){
    const l=a.receivers[i],r=b.receivers[i]
    const target=l.id===win.target
    if(l.dead&&l.dead<win.w+a.t)continue
    const check=(u,v,j,bar=-1)=>{
      const x=a.parts[j],y=b.parts[j]
      const h=sweep(x,y,u,v)
      if(!h)return
      const when=time(lin(a.t,b.t,h.t))
      if(r.dead&&win.w+when>r.dead)return
      if(target&&u.part==='shield'&&
        (lin(l.face,r.face,h.t)<=.31||lin(l.toward,r.toward,h.t)<=.31))return
      const code=!target?l.friend?'ally':'screen':
        x.part==='shaft'?'shaft':x.part==='point'&&!forward?'retract':u.part
      const contact={code,t:when,who:l.id,index:l.idx,part:x.part,outer:u.part,
        point:h.point.map(z=>quant(z,1e4)),initial:when===initial,
        graze:h.uncertain,depth:quant(h.overlap,1e4),
        spine:j,bar,source:quant(h.source),receiver:quant(h.receiver),normal:h.normal.map(y=>quant(y))}
      if(code==='shaft'||code==='retract'){
        if(!passive||when<passive.t||when===passive.t&&u.part==='shield')passive=contact
      }else best=first(best,contact)
    }
    for(let j=0;j<a.parts.length;j++){
      check(l.body,r.body,j)
      if(l.shield)for(let m=0;m<l.shield.rows.length;m++)check(l.shield.rows[m],r.shield.rows[m],j,m)
    }
  }
  return {best,passive}
}

export function judge(win,options){
  if(win.invalid)return {code:win.invalid}
  const {from,to,method}=options
  const n=options.n??(method==='B'?4:options.table.n)
  const opts={...options,candidates:options.candidates??possible(win)}
  const killed=[win.id,win.target].some(i=>win.frames[3][i].dead===win.w)
  const end=killed?Math.min(0,to):to
  let a=shape(win,opts,from),passive=null
  // For the single instant, use the immediately preceding interval to
  // establish direction only. No swept contact is imported from that step.
  const single=from===end
  const previous=single&&win.clip>6?shape(win,opts,from-1/n):null
  const count=Math.max(1,Math.round((end-from)*n))
  for(let j=1;j<=count;j++){
    const b=single?a:shape(win,opts,from+j/n)
    const forward=win.clip<=6||dot(sub(b.path[2],(previous??a).path[2]),a.forward)>1e-6
    const h=interval(win,a,b,forward,from)
    passive??=h.passive
    if(h.best){
      // A tip already behind a front shield touching the shaft must not
      // earn a body strike through that shield.
      if(h.best.code==='body'&&passive?.outer==='shield'&&passive.t<=h.best.t)
        return {...passive,behindShield:true}
      return h.best
    }
    a=b
  }
  return passive??{code:'miss'}
}

export function compare(win,table){
  const candidates=possible(win)
  const result={A:win.A}
  for(const [key,mode] of Object.entries(modes)){
    result[key]={}
    for(const method of ['B','C'])result[key][method]=judge(win,{method,table,...mode,candidates})
  }
  return result
}
