import assert from 'node:assert/strict'
import fs from 'node:fs'
import { prepareCompany, plan, riderPlan } from '../../company.js'
import { combatLayers } from '../../combat-clips.js'
import { init, step } from '../../sim.js'
import { recording } from '../../replay.js'
import { rankAt, seekView, stepView } from '../../view-motion.js'
const read = file => new Uint8Array(fs.readFileSync(new URL('../' + file + '.glb', import.meta.url))).buffer
const { clips } = await prepareCompany(read('v4/company'), read('mixamo/company'), read('riders/riders'), read('arsenal/arsenal'))
const seen = new Set()
let checks = 0
function sample(s, time) {
  const state = plan(s, time, 'mix')
  if (s.m) riderPlan(state,s,time)
  combatLayers(state,s,time,velocity=>plan({...s,velocity,endTick:-100},time,'mix'))
  for (const layer of ['/base','/upper']) {
    let total = 0
    const used = new Set()
    for (const [name, p, weight] of state.list) {
      if (!name.endsWith(layer)) continue
      assert(!used.has(name), name)
      used.add(name)
      assert(clips[name] && p>=0 && p<1 && weight>0,name)
      total+=weight
      if (name.startsWith('Act_')) {
        seen.add(name)
        if (!s.m && layer==='/base') assert(Math.max(s.velocity,s.travelSpeed)<1, name)
        if (s.u.charge) assert.fail('active stab during a charge')
      }
    }
    assert(Math.abs(total-1)<.00005,JSON.stringify(state.list))
  }
  checks++
  return state
}
for (let k=0;k<5;k++) for (let idx=0;idx<6;idx++) {
  const base={ k,u:{idx,id:idx,kit:0},m:k>=3,bow:k===2||k===4,phase:1,metres:5,velocity:0,travelSpeed:0,pre:8,endTick:240 }
  if (base.m) for(const n of [29,30]) sample({...base,transfer:{n,p:.5}},0)
  for(const [velocity,travelSpeed] of [[0,0],[.25,.25],[.8,.8],[0,1.5],[1.35,1.35],[2.6,2.6]])
    for(let i=-16;i<=26;i++) {
      const s={...base,velocity,travelSpeed}
      const t=240+i/2
      const normal=sample(s,t)
      if (k===2&&velocity>=1.35) assert(normal.list.some(([n])=>/^MixBow(Walk|Run)\/base/.test(n)))
      if (k===1) for (const rear of [0,.5,1]) sample({...s,rank:{rear,weight:1}},t)
      if (k>=2) sample({...s,u:{...s.u,kit:1},acting:{swordPose:true,portion:1}},t)
      if (k===3) sample({...s,u:{...s.u,charge:true},acting:{aligned:1,primaryGrip:true}},t)
    }
}
assert.equal(seen.size,60)
console.log(checks,'layer checks, 30 paired actions')
const b=init(23), reference=init(23), tape=recording(b)
for(let i=1;i<=832;i++){
  stepView(b)
  step(reference)
  tape.save(b)
  if([224,659,774,827].includes(i)){
    const replay=seekView(tape,i)
    for(const u of b.units.filter(u=>u.k===1&&u.hp)){
      assert.deepEqual(rankAt(b,u,.5),rankAt(replay,replay.units[u.id],.5))
    }
    assert.deepEqual(b.events,replay.events)
  }
}
assert.deepEqual(b.events,reference.events)
assert.deepEqual(b.units,reference.units)
console.log('Seed 23, 832 ticks, 4 seeks. Units, events and rank interpolation passed.')
