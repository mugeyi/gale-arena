import './hook.mjs'
import assert from 'node:assert/strict'
import * as T from 'three'
import {readFileSync} from 'node:fs'
import {setup} from './cases.js'
import {build,cursor} from './timeline.js'
import {report} from '../sim.js'
import {rigFiles} from './files.mjs'
const {actors,observe}=await import('./actors.js')
const {separation}=await import('./measure.js')
const {prepareCompany}=await import('../company.js')
const {prepareHorses}=await import('../horse-runtime.js')
const bytes=rigFiles.map(f=>new Uint8Array(readFileSync(new URL('../'+f,import.meta.url))).buffer)
const humans=await prepareCompany(...bytes.slice(0,4))
const horses=await prepareHorses(...bytes.slice(4))
const camera=new T.PerspectiveCamera(40,1.8,.06,240)
camera.position.set(0,2.5,5)
camera.lookAt(1,1.2,0)
const vec=v=>v.toArray()
const round=x=>+x.toFixed(7)
function rig(key) {
  const run=build(setup(key)),sample=cursor(run),pool=actors(horses,humans)
  return {run,pool,sample,pose(t,mode,id=0){
    const b=sample(t),frame=pool.draw(run,b,t,mode,camera)
    return {b,frame,...observe(pool.group,frame,t,id)}
  }}
}
function sweep(r,mode,start,end,n) {
  let peak=0,at,prior,delta=0,grip=0,adjusted=0
  for(let i=0;i<=(end-start)*n;i++){
    const t=start+i/n, {weapon:w,corrected}=r.pose(t,mode)
    assert(w?.kind==='骑剑','sabre unavailable at '+t)
    if(corrected)adjusted++
    grip=Math.max(grip,w.gap)
    if(prior) {
      const step=w.tip.distanceTo(prior)
      if(step>peak) {peak=step;at=t}
      delta+=step
    }
    prior=w.tip
  }
  return {start,end,n,peak:round(peak),at:round(at),travel:round(delta),grip,adjusted}
}
function wrist(key,events){
  const r=rig(key)
  const out=[]
  for(const event of events){
    const origin=event-5
    const raw=sweep(r,false,origin,origin+1,384)
    const right=Math.round(raw.at*384)/384,left=right-1/384
    const pair=[false,true].map(mode=>r.pose(left,mode).weapon.tip.distanceTo(r.pose(right,mode).weapon.tip))
    const fine=sweep(r,true,origin,origin+1,384)
    const coarse=sweep(r,true,origin,origin+1,96)
    const before=sweep(r,false,event-6,event+(event>120?3:12),24)
    const after=sweep(r,true,event-6,event+(event>120?3:12),24)
    const at=r.pose(event,false)
    const instant=at.weapon.tip
    const target=observe(r.pool.group,at.frame,event,2)
    const gap=separation(at,target)
    const anchor=r.pose(event,true).weapon.tip
    const originalAgain=r.pose(event,false).weapon.tip
    const error=instant.distanceTo(anchor)
    assert(instant.distanceTo(originalAgain)<1e-5)
    assert(error<1e-5)
    const other=Math.floor(after.at-1e-6)
    const extra96=sweep(r,true,other,other+1,96)
    const extra384=sweep(r,true,other,other+1,384)
    const info={key,event,raw,fine,coarse,before,after,extra96,extra384,left,right,pair,contact:vec(instant),gap,error}
    out.push(info)
    console.log(key,event,'peak in 1/384 step',raw.peak,'at',raw.at,fine.peak,'1/96',coarse.peak,'other 96/384',extra96.peak,extra384.peak,
      'full swing at 1/24',before.peak,before.at,after.peak,after.at,'anchor',error)
  }
  r.pool.dispose()
  return out
}
function projectile(key,id=0){
  const r=rig(key)
  const releases=r.run.log.filter(e=>e.id===id && e.kind==='fire')
  const out=[]
  for(const {tick:t} of releases){
    const release=r.pose(t,true,id)
    const a=release.b.arrows.find(a=>a.id===id)
    assert(a)
    const string=r.pool.group.children.find(o=>o.isLineSegments).geometry.attributes.position
    const middle=new T.Vector3().fromBufferAttribute(string,1)
    const error=release.weapon.grip.distanceTo(release.hand)
    const handString=middle.distanceTo(release.hand)
    const before=r.pose(t-.25,true,id)
    const free=r.pose(t+.5,true,id)
    const freeGap=new T.Vector3().fromBufferAttribute(string,1).distanceTo(free.hand)
    const tail=[]
    for(const at of [a.end-1,a.end-.75,a.end-.5,a.end-.25,a.end-.001,a.end]){
      const b=r.sample(at)
      const ref=report(b)
      const modes=[]
      for(const mode of [false,true]){
        const q=r.pose(at,mode,id)
        const w=q.weapon
        const mesh=r.pool.group.getObjectByName('looseArrow')
        modes.push({count:mesh?.count??0,tip:w?.kind==='飞箭'?vec(w.tip):null})
        assert.deepEqual(report(b),ref)
      }
      tail.push({at,logical:b.arrows.length,raw:modes[0],calibrated:modes[1]})
    }
    console.log(key,id,t,a.end,'hand',error,'string',handString,'release +.5',freeGap,'counts',
      tail.map(x=>[x.raw.count,x.calibrated.count].join('/')).join(' '))
    assert.equal(before.weapon?.kind,'弓手')
    assert(error<.001 && handString<.001)
    assert(freeGap>.01)
    assert(tail.slice(0,-1).every(x=>x.calibrated.tip))
    assert(tail.slice(1,-1).every(x=>!x.raw.tip))
    assert(!tail.at(-1).calibrated.tip)
    out.push({key,id,t,end:a.end,error,handString,freeGap,tail})
  }
  if(key==='cancel'){
    assert.equal(releases.length,0)
    for(let i=0;i<=r.run.last*4;i++) {
      const q=r.pose(i/4,true,id)
      assert(!q.frame.arrows.length && q.weapon?.kind!=='飞箭')
    }
  } else assert(releases.length>0)
  r.pool.dispose()
  return out
}

export function calibrate(){
  const wrists=[...wrist('sabre',[51,89,127]),...wrist('riderBlade',[38,77,116])]
  const shots=[...projectile('bow'),...projectile('kite'),...projectile('rush'),...projectile('bowMove2',1)]
  projectile('cancel')
  for(const r of wrists){
    assert(r.fine.grip<.001 && r.after.grip<.001 && r.fine.adjusted>0)
    assert(r.fine.peak<.025 && r.fine.peak<.45*r.coarse.peak)
    assert(r.extra384.peak<.025 && r.extra384.peak<.45*r.extra96.peak)
    assert(r.raw.peak>.5)
    assert(Math.abs(r.pair[0]-r.raw.peak)<.000001 && r.pair[1]<=r.fine.peak+.000001)
    assert.equal(r.error,0)
  }
  return {wrists,shots,cancel:'no flight'}
}
if(import.meta.main) calibrate()
