import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {setup,meta,runner,hash,load,out} from './where.mjs'
import {install} from './overlap.js'
const {step,report}=await load('sim.js')
const {variants,labels}=await load('combat-lab/trial/rules.js')
const identity=hash([meta.build,runner['overlap.js'],install(variants,labels)])
const save=out('tails'),source=new Map(),rows=[]
const files=process.argv.slice(3)
for(const dir of files.slice(0,12)){
  const g=JSON.parse(readFileSync(join(dir,'confirm.json')))
  assert.equal(g.identity,identity)
  for(const q of g.rows)source.set(q.mode+'/'+q.id,q)
}
for(const dir of files.slice(12)){
  const s=JSON.parse(readFileSync(join(dir,'series.json')))
  assert.equal(s.build,meta.build)
  for(const {id,input,branches} of s.rows){
    const q=source.get(s.mode+'/'+id)
    assert.equal(hash(input),q.input)
    const other=q.result.stats
    if(other.reason!=='timeout'&&!other.flags.denied&&!branches.K.stats.flags.denied)continue
    const result={}
    for(const [key,ref] of [['K',branches.K],['overlap11',q.result]]){
      const b=setup(input,key),notes=[],end=[],impacts=[]
      let first
      while(!b.result&&b.tick<input.ticks){
        step(b)
        const issued=b.notes
        for(const n of issued){
          if(n.code==='wall'){
            const target=b.units[n.target]
            const denied=issued.find(r=>r.mode==='charge'&&r.id===target.id&&r.code==='denied')
            assert(n.held>=6&&!n.hit.initial)
            impacts.push({n,denied,events:b.events.filter(e=>e[0]===b.tick&&e[2]===n.id&&e[3]===n.target)})
          }
          if(n.code==='recover'&&n.reason==='overlap'){
            assert.equal(n.ready,n.was)
            first??=n
          }
        }
        notes.push(...issued)
        if(b.tick%100===0||b.result){
          const commanders=b.units.filter(u=>u.k===5)
          end.push({t:b.tick,distance:Math.hypot(commanders[0].x-commanders[1].x,commanders[0].z-commanders[1].z),
            commanders:commanders.map(u=>({hp:u.hp,order:u.cmd?.mode,mounted:u.mounted,army:b.units.filter(w=>w.hp&&w.team===u.team).length,
              foes:b.units.filter(w=>w.hp&&w.team!==u.team&&Math.hypot(w.x-u.x,w.z-u.z)<3).length}))})
        }
      }
      assert.equal(hash(report(b)),ref.hash)
      assert.equal(hash(notes),ref.notes)
      result[key]={reason:b.result.reason,first,impacts,end:end.slice(-4),last:b.events.filter(e=>e[4]||e[7]).slice(-4)}
    }
    rows.push({id,mode:s.mode,seed:input.seed,order:input.rules.map(x=>x.name),result})
    console.log(input.seed)
  }
}
save('tails.json',{identity,rows})
