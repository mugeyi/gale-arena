// Offline use only. Convert final grip transforms to local metres, with
// millimetre precision. No Three import on either decision path.
import '../hook.mjs'
import * as T from 'three'
import assert from 'node:assert/strict'
import {rigFiles} from '../files.mjs'
import {poseOf} from '../wrist.js'
import {cases} from '../cases.js'
import {build,cursor} from '../timeline.js'
import {ground,wrap} from '../../sim.js'
import {read,meta,hash,save,outputDirectory} from './identity.mjs'
const {actors,observe,pt}=await import('../actors.js')
const {separation}=await import('../measure.js')
const {prepareCompany}=await import('../../company.js')
const {prepareHorses}=await import('../../horse-runtime.js')
const bytes=rigFiles.map(f=>new Uint8Array(read(f)).buffer)
const humans=await prepareCompany(...bytes.slice(0,4)), horses=await prepareHorses(...bytes.slice(4))
const camera=new T.PerspectiveCamera(40,1.8,.06,240)
const round=x=>Math.round(x*1000)/1000
import {clipId} from './fixtures.js'
function captain(group,hand){
  const obj=group.getObjectByName('gear51'),m=new T.Matrix4()
  let best
  for(let i=0;i<obj.count;i++){
    obj.getMatrixAt(i,m)
    const gap=hand.distanceTo(pt(m))
    if(gap<.001&&(!best||gap<best.gap))best={mesh:obj,gap,mat:m.clone(),grip:pt(m),kind:'直剑',
      mid:pt(m,.076,.4665),tip:pt(m,.152,.933)}
  }
  assert(best,'gear51 is not on the right hand')
  return best
}
export function capture(run){
  const sample=cursor(run),pool=actors(horses,humans)
  return {dispose:pool.dispose, at(t,id,local=true){
    const b=sample(t),u=b.units[id],f=t-b.tick+1
    const mix=(a,b)=>a+(b-a)*f
    const x=mix(u.px??u.x,u.x),z=mix(u.pz??u.z,u.z),h=ground(x,z)
    const a=u.a+wrap((u.pa??u.a)-u.a)*(1-f)
    const c=Math.cos(a)*u.sign,s=Math.sin(a)*u.sign
    camera.position.set(x,2.75+h,z+5)
    camera.lookAt(x,1+h,z)
    camera.updateMatrixWorld()
    const frame=pool.draw(run,b,t,true,camera)
    return (i,measureAgainst=null)=>{
      const p=observe(pool.group,frame,t,i)
      const v=point=>local?
        [(point.x-x)*c+(point.z-z)*s,point.y-h,(point.z-z)*c-(point.x-x)*s].map(round):
        point.toArray().map(round)
      let shield=null,path=null,edge=null
      if(p.shield) {
        assert(p.shield.gap<.001)
        const m=p.shield.mat
        shield=[v(pt(m,.06)),v(pt(m,.06,1)),v(pt(m,1.06))]
      }
      const w=b.units[i].k===5?captain(pool.group,p.hand):p.weapon
      if(w?.kind==='直剑'){
        // Already seated by gear(). Read its axis and the edge plane.
        // A point one metre off the midpoint disambiguates wrist roll.
        const L=Math.hypot(.152,.933)
        assert(w.mid.distanceTo(w.grip.clone().lerp(w.tip,.5))<1e-6)
        assert(Math.abs(w.tip.distanceTo(w.grip)-L)<.0005,'world blade length '+w.tip.distanceTo(w.grip)+' at '+t)
        path=[v(w.grip.clone().lerp(w.tip,.105/L)),v(w.mid),v(w.tip)]
        edge=v(pt(w.mat,.076+.933/L,.4665-.152/L))
      }
      if(w?.kind==='长枪')path=[v(w.grip),v(pt(w.mat,0,2.161)),v(w.tip)]
      if(w?.kind==='盾击')path=shield
      const separationBound=measureAgainst==null?null:separation({weapon:w},observe(pool.group,frame,t,measureAgainst))
      const legs=(p.root?(poseOf(p.root)?.layers??[]):[]).filter(l=>l.name.endsWith('/base'))
        .map(l=>[l.name,round(l.weight)])
      const player=b.units[i]
      return {path,edge,shield,clip:p.layers[0]?.name,err:w?.gap??null,length:edge?w.tip.distanceTo(w.grip):null,separationBound,
        legs,travel:round(20*Math.hypot(player.x-player.px,player.z-player.pz)),
        body:p.body?[v(p.body.hip),v(p.body.chest),v(p.body.head)]:null}
    }
  }}
}
export function calibrators(){
  const a=structuredClone(cases.variants),b=structuredClone(cases.repeat)
  // Passive unshielded recipient prevents block recoil from being baked in.
  // Extra HP solely to keep the dummy upright through all six sword attacks.
  a.blue=[[1,1.23,0,0,{hp:190}]]
  b.blue=[[1,2.17]]
  return [a,b]
}
export function bake(n=64){
  const clips={}, sources=calibrators()
  let maxGap=0,maxLengthError=0
  for(const input of sources){
    const run=build(input), rig=capture(run)
    for(const row of run.log.filter(r=>r.id===0&&r.damage)){
      const w=row.tick,k=clipId(run.tape.seek(w).units[0],w)
      const samples=[]
      for(let i=-3*n;i<=n;i++){
        const {clip,path,edge,shield,err,length}=rig.at(w+i/n,0)(0)
        if(length)maxLengthError=Math.max(maxLengthError,Math.abs(length-Math.hypot(.152,.933)))
        assert.equal(clip,'Act_'+String(k).padStart(2,'0')+'/upper',w+' at '+i)
        assert(path&&err!=null&&err<.001)
        maxGap=Math.max(maxGap,err)
        samples.push({path,edge,shield})
      }
      assert(!clips[k]);clips[k]={w,samples}
    }
    rig.dispose()
  }
  assert.equal(Object.keys(clips).length,9)
  const neutral=build(cases.front),rig=capture(neutral)
  // Use the defender's root, not the attacker's.
  const idle=rig.at(5,2)(2).shield
  assert(idle)
  rig.dispose()
  return {format:'infantry-straight/1',source:meta.base.build,n,clips,idle,maxGap,maxLengthError,sources}
}
if(import.meta.main){
  const table=bake()
  const dir=outputDirectory('bake')
  save(dir,'tracks.json',table)
  console.log(hash(table),table.idle,table.maxGap)
  for(const [k,{w,samples}] of Object.entries(table.clips)){
    console.log(k,w,samples[3*table.n].path)
  }
}
