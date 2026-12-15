// Dedicated verification only. No tests or generators from previous studies.
import {mkdirSync,readFileSync,writeFileSync,readdirSync,statSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {authenticate,bytes,identify,jsonHash,sha} from './identity.mjs'
import {createSession} from './session.mjs'
import {markdown} from './query.mjs'
import {contrast,mirrored} from './compare.mjs'
import {control,transit,changes,arrival} from './history.mjs'
import {openBytes} from '../index.js'

const pins=authenticate()
const eq=assert.deepStrictEqual
const checks=[]
function check(name,condition){
  assert(condition,name)
  checks.push(name)
}
async function preflight(){
  const {path,sha256}=pins.sources.OO
  const raw=bytes(path), file=identify(raw,sha256)
  delete file.movementVersion
  const legacy=Buffer.from(JSON.stringify(file))
  assert.throws(()=>identify(legacy,sha(legacy)),/identity/)
  check('missing movementVersion stays static',(await openBytes(legacy)).query().info.legacy.quality==='unsupported')
  assert.throws(()=>identify(raw,'wrong'),/unregistered/)
  const damaged=JSON.parse(raw)
  damaged.units[46].dead++
  assert.throws(()=>identify(Buffer.from(JSON.stringify(damaged)),sha256),/unregistered/)
  checks.push('wrong origin and altered bytes rejected before init')
  const c=file.units.find(u=>u.cmd).cmd
  const {transit:omit,...without}=c
  const cleared={...without,transit:false}
  eq([without,{...without,transit:true},cleared,null].map(transit),['absent',true,false,'noOrder'])
  eq(control(without),control(cleared))
  assert.throws(()=>control({...c,newField:1}),/unsupported/)
  const {target:omitted,...broken}=c
  assert.throws(()=>control(broken),/missing control/)
  const tags=changes(without,{...cleared,ox:c.ox+2,group:c.group+1})
  check('presence and coexisting control/source changes',tags.includes('reassigned')&&tags.includes('equivalent')&&tags.includes('rawChanged'))
  eq(changes(null,null),['unassigned'])
  eq(changes(c,null),['cancelled'])
  eq(changes(null,c),['assigned'])
  const f=JSON.parse(bytes(pins.sources.DD.path))
  const fixture=JSON.parse(raw)
  // S1 ledger-only fixture: split a known same-tick loss, leave all stored state unchanged.
  const i=fixture.events.findIndex(e=>e[0]===209 && e[1]==='arrow' && e[2]===46)
  const hit=fixture.events[i]
  assert(hit && hit[4]===16 && f.tick===2400)
  fixture.events.splice(i,1,[...hit.slice(0,4),6],[...hit.slice(0,4),10])
  const events=(await openBytes(Buffer.from(JSON.stringify(fixture)))).query('events',{tick:209,attacker:46,victim:98})
  check('static synthetic simultaneous person ledger',events.hits.person.hits===2 && events.hits.person.raw===16)
  eq(arrival([{},{}],[events.events[0]]).quality,'unknown')
  eq(arrival([{}],events.events).quality,'unknown')
  eq(arrival([{}],[]).quality,'none')
  checks.push('synthetic nonunique arrivals retain candidates; no hit does not identify cancellation')
}
await preflight()
if(process.argv[2]==='--preflight'){
  console.log(JSON.stringify({pins,checks,initializations:0}))
  process.exit(0)
}
const dir=process.argv[2]
assert(dir&&process.argv.length===3,'supply an unused dedicated evidence directory')
mkdirSync(dir)
const started=performance.now()
const save=(name,value)=>writeFileSync(join(dir,name),typeof value==='string'?value:JSON.stringify(value,null,2)+'\n',{flag:'wx'})
save('identity.json',{...pins,baseline:'2265c38fa02fb06cf7aa8bc62dacc7680013a703',
  verification:Object.fromEntries(['verify.mjs','compare.mjs','plan.md'].map(f=>[f,sha(bytes('replay-analysis/s3/'+f))]))})
const prior=bytes('replay-analysis/evidence-s3/ledger.ndjson')
assert.equal(sha(prior),'311f3e9e7ae221976bd9f858aa7eaf4870026c51e370eebf714ad094b7815545')
const session=await createSession(join(dir,'ledger.ndjson'),prior.toString())
const audits=[],usage={},cases=[]
const print=x=>console.log(JSON.stringify(x))
async function read(name){
  const db=await session.reconstruct(name)
  const {audit}=db
  const again=await session.reconstruct(name)
  eq(again.audit,audit)
  const q={unit:0,tick:0}
  const first=db.query('member',q)
  first.members[0].frames[0].now.x=1234
  const second=again.query('member',q)
  assert.notEqual(second.members[0].frames[0].now.x,1234)
  eq(second,db.query('member',q))
  const all=db.query('match')
  const raw=all.events.map(e=>e.raw)
  const through=audit.through
  eq(audit.frames,through+1)
  eq(audit.decisions,Math.ceil(through/10))
  eq(all.flights.length,raw.filter(e=>e[1]==='fire').length)
  if(through===2400){
    assert.throws(()=>db.query('actions',{tick:2401}))
    assert.throws(()=>db.query('commands',{from:2400,to:2401}))
    eq(db.query('actions',{tick:2400}).coverage.observed,[2400,2400])
  }else{
    eq(db.query('actions',{tick:through+1}).coverage.extent,'outside')
    eq(db.query('commands',{from:through,to:through+1}).coverage.observed,[through,through])
  }
  const deaths=new Map(raw.filter(e=>e[1]==='death').map(e=>[e[2],e[0]]))
  let steps=0,commands=0
  for(const u of all.info.roster){
    const end=deaths.get(u.id)??through
    steps+=end
    commands+=Math.ceil(end/10)
    const parts=db.query('commands',{unit:u.id}).members[0].segments
    eq(parts.length,Math.ceil(end/10))
    for(const [i,p] of parts.entries()){
      eq([p.decision,p.from,p.to],[10*i,10*i+1,Math.min(end,10*i+10)])
      eq(p.exit,deaths.get(u.id)===p.to?p.to:null)
      if(!i) eq(p.old,null)
      else{
        const last=parts[i-1]
        eq(p.old,last.clear?{...last.issued,transit:false}:last.issued)
      }
    }
  }
  eq(steps,audit.personSteps)
  eq(commands,audit.commands)
  eq(deaths.size,audit.exits)
  const repeat=db.query('match')
  eq(repeat,all)
  const metrics={...audit,matchBytes:Buffer.byteLength(JSON.stringify(all)),matchDigest:jsonHash(all),
    repeatDigest:jsonHash(repeat),simultaneousDamageGroups:[...Map.groupBy(all.events.filter(e=>e.damage),
      e=>[e.tick,e.damage.channel,e.damage.entity].join('/')).values()].filter(es=>es.length>1).length,
    unresolvedArrivals:all.flights.filter(p=>p.resolution.quality==='unknown').length}
  audits.push(metrics)
  save(name+'-audit.json',metrics)
  checks.push(name+' full, restore, append, same-direction, coverage, continuity, repeat')
  print({verified:name,through,steps,commands,used:session.stats()})
  return db
}
function sample(db,view,q,label){
  const r=db.query(view,q)
  eq(r,db.query(view,q))
  cases.push({name:db.audit.name,label,view,q,r})
  return r
}
const member=(db,unit,from,to,label)=>sample(db,'member',{unit,from,to},label).members[0]
function end(name,db){
  usage[name]=db.usage()
  session.release(name)
}

async function pairStudy(){
  const a=await read('OO')
  const b=await read('DD')
  const diff=contrast(a,b)
  save('contrast.json',diff)
  const orders=[a,b].map(db=>member(db,49,1760,1761,'左帅第 1760 拍及首步').segments.find(s=>s.decision===1760))
  eq(orders.map(s=>[s.from,s.issued.mode,s.issued.target]),[[1761,'attack',85],[1761,'hold',85]])
  eq([orders[1].issued.x,orders[1].issued.z],[-7,-3])
  eq([diff.through,diff.first.lordIssuedControl.tick,diff.first.ordinaryLegacy.tick,
    diff.first.ordinaryPosition.tick,diff.first.event.tick],[2076,1761,1791,1791,1822])
  checks.push('OO/DD independent historical projection and common prefix')
  const arrows=member(a,46,149,209,'发射、在途与受害者')
  const flying=sample(a,'member',{unit:46,tick:205},'在途箭不提前显示未来命中')
  check('in flight at window boundary',flying.members[0].flights.some(p=>p.arrow.start===205 && p.resolution.quality==='notCollected'))
  eq(arrows.flights.filter(p=>p.arrow.start>=149).map(p=>p.arrow.start),[149,205])
  const event=arrows.events.find(e=>e.tick===209 && e.actor===46 && e.attack==='arrow')
  eq([event.ref,event.victim,event.damage.raw],['/events/82',98,16])
  check('OO arrow release and actual victim',arrows.flights.some(p=>p.resolution.ref===event.ref))
  const fall=member(a,46,320,357,'离鞍、步行分列与恢复')
  const at=t=>fall.frames.find(f=>f.tick===t)
  eq([at(327).horse.exit,at(327).horse.dead,at(327).state.fall,at(357).state.up],[327,327,327,357])
  eq([320,330].map(t=>fall.segments.find(s=>s.decision===t).column),[5,37])
  check('OO down with order and no future assignment',at(330).command.column===undefined &&
    at(331).command.column===37 && at(331).limits.includes('down') && !at(357).limits.includes('down'))
  const death=member(a,46,523,531,'退出后不生成命令')
  eq(death.frames.map(f=>f.tick),[523,524])
  eq(death.segments.at(-1).exit,524)
  check('OO retained command not reissued',!!death.frames.at(-1).command && a.query('commands',{unit:46,from:525}).members[0].segments.length===0)
  const zero=await read('OO-0')
  const mid=await read('OO-327')
  const q={unit:46,tick:327}
  eq(zero.query('decisions').beats.length,0)
  eq(zero.query('actions',{tick:0}).members.length,100)
  const tail=sample(mid,'member',{unit:46,from:327,to:331},'中途截断')
  eq(tail.coverage.tail.quality,'notCollected')
  eq(mid.query('actions',q).members,a.query('actions',q).members)
  eq(tail.members[0].segments.at(-1).to,327)
  eq(mid.query('member',{unit:46,tick:331}).coverage.observed,null)
  checks.push('OO prefixes 0 and 327 stop, exact X and no 330 assignment')
  end('OO-0',zero); end('OO-327',mid); end('OO',a); end('DD',b)
}

async function gpStudy(){
  const a=await read('GP')
  const b=await read('GP-swap')
  const mapping=mirrored(a,b)
  save('mirror.json',mapping)
  const c=sample(a,'column',{team:0,column:3,from:250,to:270},'枪卫列与旧反馈')
  const g=c.columns.find(v=>v.tick===260).direct
  eq([g.arrived,g.engaged,g.blocked],[1,1,0])
  const people=[18,19,20,21].map(id=>member(a,id,258,263,'枪卫相邻步'))
  const frames=t=>people.map(u=>u.frames.find(f=>f.tick===t))
  eq(frames(260).map(f=>+f.state.braced),[0,1,1,1])
  check('GP arrived without braced',frames(261).every(f=>f.within1_2&&!f.state.braced))
  check('GP charge 88 to 18',people[0].events.some(e=>e.actor===88&&e.victim===18&&e.tick===262&&e.attack==='charge'&&e.damage.raw===34))
  sample(b,'member',{unit:mapping.map[18],from:258,to:263},'反向独立重建')
  sample(a,'decisions',{tick:260},'同拍决策前态、旧列与记忆')
  checks.push('GP official mirror plus individual analysis mapping')
  end('GP',a);end('GP-swap',b)
}
async function rlStudy(){
  const db=await read('RL')
  const people=[32,33,34,35].map(id=>member(db,id,539,551,'守位期间的输出与后来换令'))
  const hits=people.flatMap(u=>u.events.filter(e=>e.actor===u.identity.id&&e.victim===50))
  eq(hits.map(e=>[e.actor,e.tick,e.damage.raw]),[[32,540,9],[34,542,9],[35,542,9]])
  for(const p of people){
    eq(p.segments.at(-1).decision,550)
    eq(p.frames.find(f=>f.tick===550).command.mode,'hold')
    eq(p.frames.at(-1).command.mode,'attack')
  }
  checks.push('RL three earlier hits and four 551 attacks')
  end('RL',db)
}

try{
  await pairStudy()
  await gpStudy()
  await rlStudy()
  for(const {path,sha256} of Object.values(pins.sources)) eq(sha(bytes(path)),sha256)
  checks.push('four original SHA256 unchanged')
  const body=cases.map(({label,name,r})=>'## '+name+' · '+label+'\n\n'+markdown(r).replace(/^# [^\n]+\n/,'')).join('\n')
  save('samples.md','# 第二轮限定样例\n\n'+body.trimEnd()+'\n')
  save('samples.json',JSON.stringify(cases)+'\n')
  const files=Object.fromEntries(readdirSync(dir).map(f=>[f,{bytes:statSync(join(dir,f)).size,sha256:sha(readFileSync(join(dir,f)))}]))
  const summary={checks,usage,files,ledger:session.stats(),elapsedMs:performance.now()-started,peakKiB:process.resourceUsage().maxRSS}
  save('summary.json',summary)
  print(summary)
}catch(e){
  if(cases.length) save('partial-windows.json',JSON.stringify(cases)+'\n')
  save('stopped.json',{completed:checks,ledger:session.stats(),error:e.message.slice(0,600)})
  throw e
}
