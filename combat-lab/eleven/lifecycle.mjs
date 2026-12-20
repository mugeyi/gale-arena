import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {meta,load,hash,out,run,runner,trials,mirror,root} from './where.mjs'
const {archive}=await load('replay.js')
const {pair}=await load('combat-lab/joint/fixtures.js')
const {frame,basis}=await load('combat-lab/fit/shape.js')
const {tools}=await load('combat-lab/flight/bake.mjs')
const {track}=await tools(root)
const save=out('lifecycle'),tests=[],captures={},paths=[],motion=[]
function requireCase(label,ok){
  assert(ok,label)
  tests.push(label)
}
for(const [key,c] of Object.entries(trials)){
  if(c.group!=='第九轮联合验收'&&c.group!=='第十轮复验'&&c.group!=='第十一轮联合验证'&&key!=='looseHorse')continue
  const before=hash(c.input)
  const base=run(c.input,'L11')
  const lastFall=Math.max(0,...base.log.filter(n=>n.kind==='unseated').map(n=>n.tick))
  const r=lastFall&&lastFall+30>base.last?run({...c.input,ticks:lastFall+30},'L11'):base
  if(r!==base){
    assert.deepEqual(r.log.filter(n=>n.tick<=base.last),base.log)
    assert.deepEqual(r.notes.filter(n=>n.tick<=base.last),base.notes)
  }
  assert.equal(hash(c.input),before)
  if(['march10','solo10'].includes(key))requireCase(key+' no brace',!r.notes.some(n=>n.code==='wall'))
  if(key==='runWall10')requireCase(key+' brace',r.notes.some(n=>n.code==='wall'))
  if(key==='file11')requireCase('front stop',r.notes.some(n=>n.code==='denied'))
  if(key==='screen11')requireCase('no brace through shields',!r.notes.some(n=>n.code==='wall'))
  for(const n of r.notes.filter(n=>n.code==='recover')){
    assert(n.ready<=n.was&&n.ready>=n.end+15)
    const h=r.notes.find(q=>q.tick===n.tick&&q.id===n.id&&q.hit)
    assert(h&&h.mode!=='charge'&&h.mode!=='shoot')
    if(h.hit.initial)assert.equal(n.ready,n.was)
  }
  const events=r.log
  const seek=r.tape.seek.bind(r.tape)
  assert.throws(()=>archive(seek(r.last)),/private trial/)
  const taken=new Set()
  const steps=[]
  for(const n of r.notes){
    if(n.balance)continue
    assert(n.clip!==2&&n.key!=='ranger1Horse')
    if(['land','wall','shield','body'].includes(n.code)){
      const id=n.id+'/'+n.start
      assert(!taken.has(id),key+' '+id)
      taken.add(id)
      assert(n.hit.t<=n.tick&&n.hit.t>=n.tick-1)
    }
    if(n.hit?.edge&&!n.hit.edge.trustworthy){
      if(n.factor!=null)assert(n.factor<1)
      if(n.mode==='mounted'||n.mode==='general')assert(n.hit.edge.cap<1)
    }
    if(n.code==='wall')assert(!n.hit.initial&&n.held>=6&&['mount','neck'].includes(n.hit.part))
  }
  for(const e of events.filter(e=>e.kind==='unseated')){
    const up=events.find(q=>q.id===e.id&&q.kind==='on-foot')
    requireCase(key+' recovery',up&&up.tick===e.tick+30)
    for(let t=e.tick;t<up.tick;t++){
      const u=seek(t).units[e.id]
      assert(!u.mounted&&!u.wind&&!u.up)
      assert(!events.some(q=>q.id===e.id&&q.tick>e.tick&&q.tick<=t&&(q.kind==='fire'||q.damage||q.horse)))
    }
  }
  if(['switchBow','switchRider','changeLance','loseBow'].includes(key)){
    const draw=events.find(q=>q.id===0&&q.kind==='draw-sword')
    const end=events.find(q=>q.id===0&&q.kind==='sword-ready')
    requireCase(key+' sheathe',draw&&end&&draw.tick<end.tick)
    requireCase(key+' no overlap',!r.notes.some(n=>n.id===0&&n.tick>=draw.tick&&n.tick<end.tick&&['release','prepare','start','land'].includes(n.code)))
    requireCase(key+' sidearm',events.some(e=>e.id===0&&e.tick>=end.tick&&e.kind.startsWith('cut')))
  }
  if(key==='changeLance'){
    requireCase(key+' cancel once',events.filter(q=>q.kind==='kit-cancel').length===1&&seek(7).units[0].change.cancel===7)
    for(const t of [128,89,74,56,37,36,7,6,1,0]){
      const u=seek(t).units[0]
      steps.push({t,mounted:u.mounted,up:u.up,kit:u.kit,change:u.change,wind:u.wind,ready:u.ready})
    }
  }
  if(key==='loseHorse')requireCase(key+' switches path',r.notes.some(n=>n.mode==='mounted'&&n.code==='interrupted')&&r.notes.some(n=>n.mode==='general'&&n.code==='land'))
  if(key==='looseHorse')requireCase(key+' loose',events.some(q=>q.kind==='mount-loose')&&!events.some(q=>q.kind==='on-foot'))
  if(key==='shutLine')requireCase('hold costs no index',r.notes.some(n=>n.code==='holdFire')&&!events.length&&!seek(r.last).units[1].shots)
  if(key==='freeLine')requireCase('clear release',events.some(e=>e.kind==='fire'))
  if(key==='columnRide')requireCase('yield',r.notes.filter(n=>n.code==='yield').length===2)
  if(key==='apartRide')requireCase('free riders',!r.notes.some(n=>n.code==='yield')&&r.notes.filter(n=>n.mode==='charge'&&n.code==='land').length===2)
  if(key==='pairWall')requireCase('stop',r.notes.some(n=>n.code==='wall')&&r.notes.some(n=>n.code==='denied')&&!events.some(e=>e.kind==='charge'))
  if(['oneWall','turnWall'].includes(key))requireCase(key+' no aura',!r.notes.some(n=>n.code==='wall')&&events.some(e=>e.kind==='charge'))
  captures[key]={original:base.last,observed:r.last,events,steps,notes:r.notes,hash:hash(r.report)}
}
const matrix=JSON.parse(readFileSync(join(process.argv[3],'series.json')))
assert.equal(matrix.build,meta.build)
assert.equal(matrix.rows.length,126)
for(const row of matrix.rows){
  const r=run(row.input,'L11')
  assert.equal(hash(r.report),row.branches.L11.hash)
  const start=r.notes.find(n=>n.id===0&&(n.code==='prepare'||n.code==='start'))
  assert(start,row.id)
  const end=r.notes.find(n=>n.id===0&&n.start===start.start&&!n.balance&&!['prepare','start','align','lock','measure','aim'].includes(n.code))
  assert(end,row.id)
  paths.push({id:row.id,i:row.i,j:row.j,mode:start.mode,clip:start.clip??start.key,result:end.code,
    who:end.hit?.zone??end.hit?.part,first:end.hit?.t,different:row.branches.K.signatures.events!==row.branches.L11.signatures.events})
}
// Use actual clip selection on both sides. Earlier forced display probes
// alone do not establish agreement with a naturally selected attack.
for(const slot of [0,1,2,3,4,5,6,7,8])for(const flip of [0,1]){
  const k=slot<6?0:1,n=k?slot-6:slot
  const x=pair(k,1,k?2.50:slot===5?1.04:1.46,{}, {},20)
  for(let i=0;i<n;i++)x.red.unshift([0,-46,14+i*2])
  const input=flip?mirror(x):x
  const r=run(input,'L11'),id=r.tape.seek(0).units.find(u=>u.team===flip&&u.idx===n).id
  const start=r.notes.find(n=>n.id===id&&n.code==='start')
  assert(start&&start.clip!==2)
  const rig=track(r),points=[]
  const first=r.notes.find(n=>n.id===id&&n.hit)
  const times=new Set(Array.from({length:25},(_,i)=>start.end-3+i/8))
  if(first)times.add(first.hit.t)
  for(const t of [...times].sort((a,b)=>a-b)){
    const p=rig.at(t,id)
    const b=r.tape.seek(Math.ceil(t)),u=b.units[id]
    const f=frame(u,[],b.tick,t-b.tick+1),press=start.clip===6
    const actual=press&&p.disc?basis(p.root[0],p.root[2],p.axis,u.sign).world(p.disc[0]):p.world
    const expected=f.path[press?0:2]
    const mm=Math.hypot(...expected.map((v,j)=>v-actual[j]))*1000
    points.push({t,clip:p.clip,actual,expected,mm})
  }
  rig.dispose()
  motion.push({input,id,slot,flip,clip:start.clip,hit:first?.hit,code:first?.code,contactMM:points.find(p=>p.t===first?.hit.t)?.mm,points})
}
save('cases.json',{build:meta.build,runner,tests,paths,motion,captures})
console.log(tests.length,paths.length,motion.map(r=>r.clip))
