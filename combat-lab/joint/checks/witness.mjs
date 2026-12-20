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
for(const key of ['swordHorse','swordDown','spearLord','captainFoot','captains','footLancer','footSidearm','footRider','loseHorse','loseBow','changeLance','pairWall','checked','braceCav','charge','opposed','switchBow','switchRider'])
  input.push({key,input:trials[key].input})
const rows=[]
for(const job of input){
  const {key,input,id}=job
  const r=run(input,'J'),rig=track(r)
  for(const n of r.notes){
    if(id!=null&&n.id!==id||n.mode==='shoot'||!n.hit||!['land','body','shield','wall','denied','overlap'].includes(n.code))continue
    const h=n.hit,t=h.t,b=r.tape.seek(n.tick),u=b.units[n.id],v=structuredClone(b.units[h.who]),f=t-n.tick+1,p=rig.at(t,n.id)
    if(!p.world)continue
    // At a lethal mount hit the stored checkpoint is already on the
    // ground. Use its pre-damage posture with this step's final roots.
    if(v.fall===n.tick){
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
    assert(receivers.length)
    const distance=Math.min(...receivers.flatMap(a=>model.map(m=>closest(m.a,m.b,a.a,a.b).gap-m.r-a.r)))
    rows.push({key,id:n.id,who:v.id,clip:p.clip,mode:n.mode,code:n.code,zone,t,hit:h.point,
      tip,predicted,tipMM:Math.round(Math.hypot(...sub(predicted,tip))*10000)/10,
      separationMM:Math.round(distance*10000)/10,hash:hash(r.report)})
  }
  rig.dispose()
}
save('witness.json',{build:meta.build,runner,rows})
console.log(rows.length)
