import assert from 'node:assert/strict'
import {root,load,meta,out,run,trials,hash,runner} from './where.mjs'
const save=out('motion')
const {tools}=await load('combat-lab/flight/bake.mjs'),{track}=await tools(root)
const {arrowAt}=await load('combat-lab/flight/space.js')
const rows=[],runs=[]
const samples=[
  ['loftLine',1],['archGap',1],['shortAlly',1],['lowVolley',2],['slantBow',0],['stopBow',0],
  ['drawHit',0],['lastHit',0],['softHit',0],['earlyHeavy',3],['lateHeavy',3],['bothHeavy',3],
  ['braceCav',5],['lineCav',0],['battle',8],['allFive',9],['packed',4],['shiftRow',4]]
const mm=(x,y)=>Math.round(1e4*Math.hypot(...x.map((v,i)=>v-y[i])))/10
for(const [key,id] of samples)for(const v of ['G','H']){
  const r=run(trials[key].input,v),rig=track(r)
  runs.push({key,id,v,hash:hash(r.report)})
  const notes=r.notes.filter(n=>n.id===id)
  const mark=notes.find(n=>n.balance&&n.code==='break')
  const shot=notes.find(n=>n.code==='release')
  const impact=notes.find(n=>n.hit)
  const t=mark?.tick??shot?.tick??impact?.hit.t??notes[0]?.tick??10
  const times=new Set([-1,-.25,0,.25,1,2,4].map(d=>t+d))
  if(shot){
    const end=notes.find(n=>n.start===shot.start&&n.hit)?.hit.t??shot.arrow.end
    for(const u of [(t+end)/2,end-.002,end+.002])times.add(u)
  }
  const frames=[]
  for(const tick of [...times].filter(x=>x>0&&x<r.last).sort((a,z)=>a-z)){
    const p=rig.at(tick,id),s=r.tape.seek(Math.ceil(tick)).units[id]
    const prior=frames.at(-1)
    const arrow=shot&&p.kind==='飞箭'&&tick>=shot.tick?arrowAt(shot.arrow,tick):null
    if(mark&&mark.mode==='shoot'&&tick>=mark.tick)assert.notEqual(p.kind,'飞箭')
    frames.push({...p,wind:s.wind,ready:s.ready,animEnd:s.animEnd,
      handDelta:prior?.hand&&p.hand?mm(p.hand,prior.hand):null,tipError:arrow?mm(arrow,p.world):null})
  }
  rows.push({key,v,id,t,frames,notes:notes.slice(0,8)})
  rig.dispose()
}
save('poses.json',{build:meta.build,runner,runs,rows})
console.log(runs.length,rows.reduce((a,b)=>a+b.frames.length,0))
