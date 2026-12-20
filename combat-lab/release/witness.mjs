// Direct spatial diagnostic. Keep the authority's target proxy, substitute
// the displayed prop only and measure separation at the recorded instant.
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {root,meta,out,hash,load,run,trials,runner} from './where.mjs'
const {tools}=await load('combat-lab/flight/bake.mjs'),{track}=await tools(root)
const {frame,basis}=await load('combat-lab/fit/shape.js')
const {silhouette,weapon}=await load('combat-lab/flight/space.js')
const {hedge}=await load('combat-lab/flight/close.js')
const {closest,segment,disk,unit,sub,add}=await load('combat-lab/infantry/geometry.js')
const save=out('witness')
const records=JSON.parse(readFileSync(join(process.argv[3],'cases.json')))
assert.equal(records.build,meta.build)
const input=records.motion.map(r=>({key:'slot'+r.slot+'_'+r.flip,id:r.id,input:r.input}))
for(const key of ['bash10','thrust10','runWall10','swordHorse','swordDown','spearLord','captainFoot','captains','footLancer','footSidearm','footRider','loseHorse','loseBow','changeLance','pairWall','checked','braceCav','charge','opposed','switchBow','switchRider'])
  input.push({key,input:trials[key].input})
const rows=[]
const cuts=new Set(['slot5_0','slot5_1','slot6_0','slot6_1','slot7_0','slot7_1','slot8_0','slot8_1','switchBow','switchRider'])
for(const job of input)for(const variant of (cuts.has(job.key)?['J','only10','two10','four10','K','fine10','ref10']:['J','only10','K'])){
  const {key,input,id}=job
  const r=run(input,variant),rig=track(r)
  for(const n of r.notes){
    if(id!=null&&n.id!==id||n.mode==='shoot'||!n.hit||!['land','body','shield','wall','denied','overlap'].includes(n.code))continue
    const h=n.hit,t=h.t,b=r.tape.seek(n.tick),u=b.units[n.id],v=structuredClone(b.units[h.who]),f=t-n.tick+1,p=rig.at(t,n.id)
    if(!p.world)continue
    // At a lethal mount hit the stored checkpoint is already on the
    // ground. Use its pre-damage posture with this step's final roots.
    if(v.fall===n.tick||r.log.some(e=>e.tick===n.tick&&e.id===v.id&&e.kind==='mount-loose')){
      const prev=r.tape.seek(n.tick-1).units[v.id]
      Object.assign(v,{mounted:prev.mounted,buckler:prev.buckler,fall:prev.fall,up:prev.up})
    }
    const w=basis(p.root[0],p.root[2],p.axis,u.sign).world
    const press=n.clip===6,zone=h.zone??h.part
    const field=!!n.field
    const tip=press?w(p.disc[0]):p.world,hand=p.grip&&w(p.grip)
    const point=['longarm','pike','hedge','charge','point'].includes(n.mode)||n.clip>=7
    const segmentLength=field&&!['hedge','pike'].includes(n.mode)?.22:.2
    const width=field&&!point?.036:.032
    const model=press?disk(p.disc.map(w)).rows:[segment(point?add(tip,unit(sub(hand,tip)),segmentLength):w(p.base),tip,width,'prop')]
    let receivers,predicted
    if(field){
      receivers=silhouette(v,f).parts.filter(a=>a.part===zone)
      predicted=n.code==='wall'?hedge(u,v,f,h.rear,b.trial.field).point.b:weapon(u.field,u,t,f).blade.b
    }else{
      const a=frame(u,[v],n.tick,f),receiver=a.receivers.find(x=>x.zone===h.zone)
      assert(receiver,key+JSON.stringify(h))
      receivers=h.bar<0?[receiver.body]:receiver.shield.rows
      predicted=a.path[press?0:2]
    }
    assert(receivers.length,JSON.stringify({key,variant,zone,h,tick:n.tick,fall:v.fall,up:v.up,mounted:v.mounted,parts:silhouette(v,f).parts.map(x=>x.part)}))
    const distance=Math.min(...receivers.flatMap(a=>model.map(m=>closest(m.a,m.b,a.a,a.b).gap-m.r-a.r)))
    rows.push({variant,key,start:n.start,tick:n.tick,id:n.id,who:v.id,clip:p.clip,mode:n.mode,code:n.code,zone,t,hit:h.point,
      tip,predicted,tipMM:Math.round(Math.hypot(...sub(predicted,tip))*10000)/10,
      separationMM:Math.round(distance*10000)/10,hash:hash(r.report)})
  }
  rig.dispose()
}
const used=r=>['land','body','shield','wall'].includes(r.code)
const original=r=>!['bash10','thrust10','runWall10'].includes(r.key)
const group=v=>rows.filter(r=>r.variant===v&&original(r)&&used(r))
const baseline=JSON.parse(readFileSync('.experiments/joint-witness-1797704426610/witness.json'))
assert.equal(baseline.build,meta.motion)
const clean=({variant,start,tick,...r})=>r
assert.deepEqual(JSON.parse(JSON.stringify(rows.filter(r=>r.variant==='J'&&original(r)).map(clean))),baseline.rows)
const stats=a=>({n:a.length,over5:a.filter(r=>r.separationMM>5).length,max:Math.max(...a.map(r=>r.separationMM)),tip:Math.max(...a.map(r=>r.tipMM))})
const groups=Object.fromEntries(['J','only10','K'].map(v=>[v,stats(group(v))]))
const same=r=>z=>r.key===z.key&&z.id===r.id&&z.who===r.who&&z.code===r.code&&r.start===z.start&&r.zone===z.zone&&r.clip===z.clip
const changes=group('J').filter(r=>r.separationMM>5).map(r=>{
  const z=group('only10').find(same(r))
  assert(z,r.key)
  return {key:r.key,id:r.id,clip:r.clip,t:r.t,after:z.t,beforeMM:r.separationMM,afterMM:z.separationMM}
})
const cutsReport={}
for(const v of ['two10','four10','K','fine10','ref10']){
  const found=group(v).filter(r=>cuts.has(r.key)&&/Act_0[6-9]/.test(r.clip))
  const offsets=found.map(r=>group('ref10').find(same(r))).map((z,i)=>z?Math.abs(z.t-found[i].t)*50:null)
  cutsReport[v]={...stats(found),matched:offsets.filter(x=>x!=null).length,maxDeltaMs:Math.max(...offsets)}
}
save('witness.json',{build:meta.build,runner,groups,changes,cutsReport,rows})
console.log(groups,cutsReport)
console.log(rows.length)
