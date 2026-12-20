import assert from 'node:assert/strict'
import {load,meta,read,out,hash,run,setup,record,score,trials,runner} from './where.mjs'
const {step}=await load('sim.js')
const {step:original}=await load('original-sim.js')
const {archive}=await load('replay.js')
const {cursor}=await load('combat-lab/timeline.js')
const save=out('verify'),gold=JSON.parse(read('sixth.json'))
const stats={prior:0,matched:0,officialSteps:0,seeks:0,views:0,archives:0}
const evidence={}
for(const [key,old] of Object.entries(gold)){
  const input=trials[key].input
  assert.deepEqual(input,old.input)
  stats.prior++
  for(const [k,expected] of Object.entries(old.branches)){
    const r=run(input,k)
    assert.equal(hash(r.report),expected.hash,key+' '+k)
    assert.equal(hash(r.notes),expected.notes,key+' '+k)
    stats.matched++
  }
  const a=setup(input,'A'),z=setup(input,'A')
  while(!a.result&&a.tick<input.ticks){
    step(a);original(z)
    assert.deepEqual(a,z)
    stats.officialSteps++
  }
}
assert.equal(stats.prior,305)
const {probeIds}=await load('combat-lab/balance/layouts.js')
for(const key of [...Object.keys(trials).filter(k=>trials[k].group==='第八轮验收'),...probeIds,'bothHeavy','stopBow','battle','charge','checked','opposed','posthumous','unseat','tradeAir','rideThrough']){
  const input=trials[key].input
  const pair={}
  for(const variant of ['G','H','I']){
    const r=run(input,variant),h=setup(input,variant),view=cursor(r)
    const points=new Set([0,1,19,20,21,r.last])
    for(const n of r.notes)if(n.balance||n.hit)for(const d of [-1,0,1])points.add(n.tick+d)
    for(let t=0;t<=r.last;t++){
      if(t)step(h)
      if(points.has(t)){assert.deepEqual(r.tape.seek(t),h);stats.seeks++}
      assert.deepEqual(view(t),h);stats.views++
    }
    assert.throws(()=>archive(h),/private trial/)
    stats.archives++
    pair[variant]={...record(r),hash:hash(r.report),stats:score(r)}
  }
  evidence[key]={input,...pair}
}
const tests=[]
const get=(key,v='H')=>evidence[key][v]
function expect(k,truth){assert(truth,k);tests.push(k)}
const has=(key,code,v)=>get(key,v).notes.some(n=>n.code===code)
const damage=(k,t,what='strike')=>get(k).events.some(e=>e[0]===t&&e[1]===what)
expect('front caught, loft cleared',has('loftLine','friend','G')&&has('loftLine','loft')&&has('loftLine','arrive'))
expect('gap flat',!has('archGap','loft')&&has('archGap','arrive'))
expect('short screen',has('shortAlly','friend')&&!get('shortAlly').stats.people)
expect('no priority rewrite',!has('weakOrder','assign')&&!has('weakOrder','lane')&&get('weakOrder').stats.peak===8)
expect('reduce overkill',has('lowVolley','assign')&&get('lowVolley').stats.waste<get('lowVolley','G').stats.waste)
expect('role unchanged',get('focusOrder').notes.filter(n=>n.code==='assign').every(n=>n.target>=9&&n.target<=11))
expect('arrow read',has('slantBow','arrive')&&has('stopBow','arrive'))
expect('delay cancel',has('drawHit','break')&&!has('drawHit','release')&&has('drawHit','release','G'))
expect('same tick release',damage('lastHit',15,'fire')&&damage('lastHit',15)&&!has('lastHit','break'))
expect('weak shield',damage('softHit',7,'strike-block')&&!has('softHit','break')&&damage('softHit',11))
expect('precommit cancelled, recovered',has('earlyHeavy','break')&&damage('earlyHeavy',100))
expect('committed',!has('lateHeavy','break')&&damage('lateHeavy',76))
expect('simultaneous',damage('bothHeavy',74,'charge')&&damage('bothHeavy',74))
expect('shooter dies',damage('posthumous',18,'death')&&damage('posthumous',22,'arrow'))
expect('mutual',get('tradeAir').stats.deaths===2)
expect('fast straight',get('lineCav').stats.charge===150&&get('rushCav').stats.charge===0)
expect('brace',get('braceCav').stats.charge===0&&get('braceCav').stats.horse>0)
expect('mount double',get('opposed').stats.chargeMount===126)
expect('unseat',get('unseat').events.some(e=>e[1]==='on-foot'))
expect('friendly risk',get('battle').stats.stopped>0&&has('battle','lane'))

const live=k=>get(k,'I')
const saw=(k,c)=>has(k,c,'I')
expect('committed draw survives',saw('pinch','release')&&!saw('pinch','break')&&has('pinch','break'))
expect('early hurt still interrupts',saw('drawHit','break')&&!saw('drawHit','release'))
expect('same tick release survives',saw('lastHit','release')&&!saw('lastHit','break'))
expect('precommit heavy',saw('earlyHeavy','break')&&!saw('lateHeavy','break'))
expect('same step clashes',!saw('bothHeavy','break')&&saw('bothHeavy','land'))
expect('keep exact focus',live('weakOrder').stats.peak===8&&!saw('weakOrder','assign')&&!saw('weakOrder','lane'))
expect('one reserve for 12 HP',live('oneLeft').notes.filter(n=>n.code==='release'&&n.target===9).length===1)
expect('early lethal draw protected',['twoWaves','twoRanks'].every(k=>live(k).stats.fire===8&&!saw(k,'lost')))
expect('friendly slot recheck',saw('packed','wait')&&live('packed').stats.fails.ally<get('packed').stats.fails.ally)
expect('line gap is real',live('lane').stats.people>live('packed').stats.people)
expect('front overhang',get('horseFront').notes.some(n=>n.mode==='charge'&&n.code==='overlap')&&live('horseFront').notes.some(n=>n.mode==='charge'&&n.code==='land'&&!n.hit.initial))
expect('retain both riders',live('opposed').stats.chargeMount===126)
expect('no retroactive spear',saw('checked','denied')&&live('braceCav').stats.charge===0&&live('braceCav').stats.flags.wall===3)
expect('no friendly shortcut',saw('shortAlly','friend')&&!live('shortAlly').stats.people)
expect('posthumous flight',live('posthumous').events.some(e=>e[1]==='arrow')&&live('tradeAir').stats.deaths===2)
expect('unseat recovery',live('unseat').events.some(e=>e[1]==='on-foot'))
const {readFileSync}=await import('node:fs')
const probe=JSON.parse(readFileSync('.experiments/balance-probe-1797678669511/series.json'))
const legacy=JSON.parse(readFileSync('.work/combat-final-1797681934208/trial.json'))
assert.equal(legacy.build,meta.previous)
assert.equal(probe.build,legacy.previous)
stats.seventh=0
for(const {input,id,branches} of probe.rows){
  const r=run(input,'H')
  for(const [k,v] of [['hash',r.report],['notes',r.notes]])assert.equal(hash(v),branches.H[k],id+' H '+k)
  stats.seventh++
}
save('verified.json',{build:meta.build,runner,stats,tests,evidence})
console.log(stats,tests.length)
