// Static evidence only. No historical scripts, no execution or validation of plan expressions.
import {audit} from './guard.mjs'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {openBytes,openObject} from './index.js'
import {markdown} from './format.js'
import {gesture} from './events.js'
import {run} from './cli.mjs'

const inputs=[
  {
    "path": "mounts-v24/sample.json",
    "expected": "1d674a8dd4f4c45eaf5db63ba62e8650859dae8459462dd43443f54a83fe2843"
  },
  {
    "path": "m43-round1/main/late-3-9-4-OO.json",
    "expected": "e79a4913cb0a166bf4ec62367539a8ac2d7127b62dc7f63e96e6850f944ad51e"
  },
  {
    "path": "m43-round1/main/late-3-9-4-DD.json",
    "expected": "80a23bbdc1db6882ce2ded3c032970e77011cf52baed448ef5830880e87c2e55"
  },
  {
    "path": "m43-round3/trace/A-GP-73024193-P1-v10.json",
    "expected": "0b13923a4b47ff5c91db7a39e5fa903f191d0ff7d36cf6c7747fe8c4205af2aa"
  },
  {
    "path": "m43-round3/trace/B-O1-73024193-RL-v10.json",
    "expected": "9ed2b5a92a5a460a0a3fc2b70cfb7d484dfced5bf714c2dcfc68f174b3e17b04"
  }
]
const digest=data=>createHash('sha256').update(data).digest('hex')
const pack=v=>JSON.stringify(v,null,2)+'\n'
const log=[],samples=[],failures=[]
const dir=process.argv[2]
const test=async(name,fn)=>{
  try {await fn();log.push({name,ok:true})}
  catch(e){log.push({name,ok:false,reason:e.detail??e.code??e.name}); console.error('FAIL',name,e.detail??e.code,e.stack?.split('\n').find(s=>s.includes('verify.mjs:')))}
}
const eq=assert.deepStrictEqual
const snapshot=()=>inputs.map(({path})=>digest(readFileSync(path)))
const initial=snapshot()
eq(initial,inputs.map(i=>i.expected))
const raw=[],db=[],stats=[]
for(const [n,{path}] of inputs.entries()){
  const start=performance.now()
  const bytes=readFileSync(path)
  const analyzer=await openBytes(bytes)
  const parsed=performance.now()
  const full=analyzer.query('export')
  const json=JSON.stringify(full)+'\n'
  const end=performance.now()
  const {info}=full
  stats.push({path,bytes:bytes.length,shaBefore:initial[n],index:info.pairs??{
    beats:info.beats,columns:info.columns,events:info.events,units:info.units,mounts:info.mounts},
    readIndexMs:+(parsed-start).toFixed(2),exportMs:+(end-parsed).toFixed(2),
    exportBytes:Buffer.byteLength(json),exportSHA256:digest(json)})
  db.push(analyzer)
  const f=JSON.parse(bytes)
  raw.push(f)
  await test('原件 '+n+' · 内容引用及文件隔离',()=>{
    eq(full.source.sha256,initial[n])
    eq(full.verification.resimulated,false)
    eq(full.verification.anomaly,false)
    assert(!json.includes('"program":')&&!json.includes('"plans":[{')&&!json.includes('"entries":'))
    if(n===0) return
    eq(full.events.map(e=>e.raw),f.events)
    eq(full.columns.map(c=>c.direct),f.decisions.flatMap(d=>d.groups))
    eq(full.saved.units,f.units)
    eq(full.saved.mounts,f.mounts)
    eq(full.saved.memory,f.memory)
    eq(full.saved.arrows,f.arrows)
    for(const m of full.saved.mounts) eq(f.units[m.owner].mount,m.id)
    for(const e of full.events) eq(f.events[e.index],e.raw)
    for(const s of full.sides) {
      const own=f.units.filter(u=>u.team===s.team)
      eq(s.received.person.loss,own.reduce((v,u)=>v+(u.capacity??[110,86,67][u.k])-u.hp,0))
      eq(s.received.mount.loss,f.mounts.filter(m=>m.team===s.team).reduce((v,m)=>v+m.capacity-m.hp,0))
    }
  })
  await test('原件 '+n+' · 重复读取、对象不变与交错查询',async()=>{
    const original=JSON.stringify(f)
    const copy=await openObject(f)
    eq(JSON.stringify(f),original)
    const second=await openBytes(bytes)
    const view=n?'unit':'tournament', q=n?{unit:18,from:170,to:245}:{row:0}
    const a=analyzer.query(view,q),before=JSON.stringify(a)
    analyzer.query('inspect')
    const b=second.query(view,q)
    second.query('inspect')
    eq(a,b)
    eq(JSON.stringify(a),before)
    eq(copy.query(view,q).info,a.info)
    a.info.players[0].name='mutated projection'
    eq(analyzer.query(view,q),b)
    eq(JSON.stringify(second.query('export'))+'\n'===json,true)
    eq(JSON.stringify(f),original)
    eq(digest(bytes),initial[n])
  })
}
const [cup,oo,dd,gp,rl]=db
function example(n,view,filters,label){
  const r=db[n].query(view,filters)
  samples.push({label,source:inputs[n].path,view,filters,output:r})
  return r
}
await test('赛事 · 计分一次、方向身份、原始索引',()=>{
  const a=example(0,'tournament',{row:0},'赛事首行')
  eq(a.info.pairs,12)
  eq(a.info.format,'gale-cup/4')
  eq(a.standingsAll.map(p=>[p.i,p.points,p.rank]),[[1,15,1],[2,15,1],[0,6,3]])
  const m=a.matches[0]
  eq(m.directions.map(x=>x.players),[[0,1],[1,0]])
  eq(m.directions[1].summary.quality,'notCollected')
  eq(m.sides,raw[0].rows[0].sides)
  eq(m.directions[1].state,raw[0].rows[0].hashes[1].state)
  eq(cup.query('tournament',{directionId:m.directions[1].id}).matches,[m])
  eq(cup.query('tournament',{player:0,opponent:1,seed:17,field:'standard',reason:'commander',
    outcome:'loss',from:929,to:929,groupId:m.groupId,ref:'/rows/0'}).matches,[m])
  eq(cup.query('tournament',{row:0,outcome:'win',team:1}).matched,1)
  eq(cup.query('tournament',{row:0,reason:'both'}).matched,0)
  assert.throws(()=>cup.query('events'))
})
await test('3/9 · 决策与普通兵清零',()=>{
  for(const [n,column,mode,x,z] of [[1,1,'attack',13.7685195,-6.6611194],[2,2,'hold',-7,-3]]){
    const a=example(n,'group',{tick:1760,unit:49},n===1?'OO 左帅':'DD 左帅')
    const c=a.columns[0]
    eq([c.team,c.column,c.mode,c.direct.ids,c.direct.x,c.direct.z,c.firstPossible],[0,column,mode,[49],x,z,1761])
    eq(a.info.result,n===1?{winner:1,reason:'commander',tick:2076}:{winner:-1,reason:'timeout',tick:2400})
  }
  const s=example(2,'summary',{},'DD 两侧节点').sides[1]
  eq([s.firstZero.tick,s.firstZero.remainingSeconds,s.lord.fall,s.lord.up],[2214,9.3,1641,1671])
  eq(dd.query('team',{team:1}).side,s)
})
await test('枪卫 · G 与冲击分开',()=>{
  const a=example(3,'group',{tick:260,team:0,column:3,rule:3},'枪卫原反馈')
  const g=a.columns[0].direct
  eq([g.ids,g.mode,g.status,g.cohesion,g.arrived,g.engaged,g.blocked],[[18,19,20,21],'hold','engaged',0.98271,1,1,0])
  assert(!('braced' in g))
  const e=example(3,'events',{tick:262,attacker:88,victim:18},'冲击原事件').events[0]
  eq(e.raw,[262,'charge',88,18,34,29.9078046])
  eq(gp.query('events',{ref:'/events/75',type:'charge',index:75}).events,[e])
})
await test('四弓 · 三次命中早于转攻',()=>{
  const e=example(4,'events',{victim:50,from:540,to:542},'四弓守中命中').events
  eq(e.map(v=>v.raw),[[540,'cut-block',32,50,9],[542,'cut-block',34,50,9],[542,'cut-block',35,50,9]])
  const g=example(4,'group',{unit:32,from:540,to:550},'四弓换令').columns
  eq(g.map(c=>c.mode),['hold','attack'])
  eq(g[1].members,[32,33,34,35])
  eq(g[1].firstPossible,551)
  assert(e.every(v=>v.tick<g[1].firstPossible))
  eq(rl.query('events',{from:542,to:542,victim:50}).events,e.slice(1))
})
await test('46 · 离鞍原始字段、伤害与条件推导',()=>{
  const a=example(1,'unit',{unit:46,from:327,to:327},'成员 46 离鞍')
  const g=a.exitEvidence
  eq([g.mount,g.owner,g.exit,g.direct.animEnd,g.direct.pre,g.direct.aim],[10,46,327,332,6,86])
  eq(g.direct,raw[1].mounts[10].gesture)
  eq(g.derived.start,327)
  eq(g.derived.release.quality,'unknown')
  eq(a.received.mount,{hits:1,raw:18,loss:7,over:11,proportional:7})
  eq(a.events.map(e=>e.raw),[[327,'cut-mount',86,46,0,null,null,18],[327,'mount-down',46],[327,'unseated',46]])
  eq(a.coverage.count,3)
  eq(a.coverage.assignments,0)
  eq(oo.query('unit',{unit:46}).events.find(e=>e.type==='on-foot').tick,357)
})
await test('无匹配、缺测、截断与非内置编组',()=>{
  const empty=example(3,'events',{from:0,to:0},'空窗口')
  eq(empty.coverage.quality,'none')
  eq(gp.query('events',{from:700}).coverage.beyondSave.quality,'exited')
  const u=gp.query('unit',{unit:18})
  eq(u.evidence.unavailable.individualHistory.quality,'notCollected')
  assert(u.assignments.every(a=>!('cmd' in a)&&!('target' in a)))
  eq(u.info.players[0].name,'护卫 GP')
  eq(u.assignments.find(x=>x.tick===260).column,3)
})

// Synthetic records only, no match generation. Use existing embedded plans unchanged.
function fixture() {
  const units=[],mounts=[]
  for(let team=0;team<2;team++) for(let idx=0;idx<5;idx++){
    const id=units.length,mounted=idx===4
    const u={id,idx,team,j:mounted?0:idx,k:mounted?5:0,x:0,z:0,hp:mounted?146:110,dead:0,cmd:null,mounted}
    if(mounted){
      Object.assign(u,{capacity:146,mount:team,fall:0,up:0})
      mounts.push({id:team,owner:id,team,capacity:66,hp:66,dead:0,loose:0})
    }
    units.push(u)
  }
  return {synthetic:true,version:10,movementVersion:1,slopes:false,tick:0,result:null,seed:0,
    ruleset:63,memory:[Array(16).fill(0),Array(16).fill(0)],plans:raw[1].plans,units,mounts,
    counts:[[4,0,0,0,0],[4,0,0,0,0]],arrows:[],events:[],decisions:[]}
}
function column(id,ids,more={}){
  return {id,team:0,ids,mode:'hold',size:ids.length,width:0,cx:0,cz:0,x:0,z:0,face:0,
    cohesion:1,arrived:1,blocked:0,engaged:0,status:'arrived',...more}
}
function frames(...rows){
  const f=fixture()
  f.tick=(rows.length-1)*10+1
  f.decisions=rows.map((groups,i)=>({tick:i*10,groups}))
  return f
}
await test('合成 · 首拍、同号完全换人、未分配、消失与复现',async()=>{
  const a=await openObject(frames([column(0,[0,1])],[column(0,[2,3])],[],[column(0,[0])]))
  const [x,y,z]=a.query('group').columns
  eq(x.change.previous.quality,'notApplicable')
  eq(x.following.retention,{n:0,d:2,value:0})
  eq(y.change.continued,false)
  eq(y.incoming,[])
  eq(y.following.disappeared,true)
  eq(z.change.previous,'reappeared')
  eq(z.following.quality,'notCollected')
  eq(a.query('unit',{unit:0}).assignments.map(a=>a.change),['initial','left','unassigned','joined'])
})
await test('合成 · 步骑拆列、共享名额、再合并',async()=>{
  const q={quota:3,candidates:4}
  const a=await openObject(frames([column(0,[0,1,4])],
    [column(0,[4],q),column(32,[0,1],{...q,rule:0,detached:true})],[column(0,[0,1,4])]))
  const {columns:c,rules:r}=a.query('group')
  eq(c[0].split,true)
  eq(c[0].outgoing.map(e=>e.common),[[4],[0,1]])
  eq(c[3].merged,true)
  eq(c[0].following.retention.value,1/3)
  eq([r[1].size,r[1].quota,r[1].candidates,r[0].following.retention.value],[3,3,4,1])
  eq(a.query('unit',{unit:0}).assignments[1].change,'columnChanged')
})
function loss(){
  const f=frames([column(0,[0,1,2]),column(2,[3])],[column(0,[1,3]),column(2,[2])])
  f.events=[[4,'strike',5,0,80],[4,'strike',6,0,45],[4,'death',0]]
  Object.assign(f.units[0],{dead:4,hp:0})
  return f
}
await test('合成 · 牺牲、调入、调出与多人同一步过量',async()=>{
  const a=await openObject(loss())
  const [x,y]=a.query('group',{column:0}).columns
  eq([x.following.died,x.following.leftAlive,y.change.joined],[[0],[2],[3]])
  eq([x.following.survival.value,x.following.retention.value,y.change.fresh.value],[2/3,1/2,1/2])
  eq(a.query('unit',{unit:2}).assignments[1].change,'reassigned')
  const e=a.query('events',{victim:0})
  eq(e.events.map(v=>[v.damage.loss,v.damage.over,v.damage.proportional]),[[80,0,70.4],[30,15,39.6]])
  eq(e.hits.person.loss,110)
})
await test('合成 · 零分母、同时死亡与双帅同亡',async()=>{
  const f=loss()
  f.decisions[0].groups=[column(0,[0])]
  const a=await openObject(f)
  eq(a.query('group').columns[0].following.retention.quality,'notApplicable')
  f.tick=11
  f.events.push([11,'strike',1,9,146],[11,'strike',6,4,146],
    [11,'mount-loose',4],[11,'mount-loose',9],[11,'death',4],[11,'death',9],[11,'end',-1,'both'])
  for(const m of f.mounts){
    Object.assign(m,{exit:11,loose:11})
    Object.assign(f.units[m.owner],{mounted:false,dead:11,hp:0})
  }
  f.result={winner:-1,reason:'both',tick:11}
  const b=await openObject(f)
  eq(b.query('summary').info.result.reason,'both')
})
await test('合成 · 初态、中途、无移动声明、未知事件',async()=>{
  const f=fixture()
  eq((await openObject(f)).query('inspect').info.beats,0)
  const mid=frames([])
  delete mid.movementVersion
  mid.events=[[1,'unknown-event',0,9,10]]
  const a=await openObject(mid)
  const r=a.query('events')
  eq(r.events[0].unknown,true)
  eq(r.events[0].raw,mid.events[0])
  eq(r.hits.person.loss,0)
  eq(r.info.result,null)
  assert(!Object.hasOwn(r.info,'movementVersion'))
  eq(r.info.legacy.quality,'unsupported')
  eq(a.query('events',{from:2}).coverage.beyondSave.quality,'notCollected')
})
await test('合成 · 旧动作残留、到期、哨兵、缺字段、无效记录',()=>{
  const m={id:0,owner:4,team:0,exit:9}
  const derive=direct=>gesture({...m,gesture:direct},fixture().units).derived
  eq(derive({animEnd:8,aim:8,pre:4}).status,'past')
  eq(derive({animEnd:9,aim:8,pre:4}).status,'due')
  eq(derive({animEnd:-100,aim:8,pre:4}).status,'sentinel')
  eq(derive({aim:8}).quality,'unknown')
  eq(derive({animEnd:18,aim:8,pre:4}).status,'invalid')
  eq(derive({animEnd:10,aim:1,pre:4}).status,'invalid')
})
for(const [name,change] of [
  ['重复人员',f=>f.units[1].id=0],['人马错配',f=>f.mounts[0].owner=5],
  ['事件越界',f=>f.events.push([2,'fire',1,8])],['决策越界',f=>f.decisions[0].tick=2],
  ['名单冲突',f=>f.decisions[0].groups.push(column(2,[0]))],['终局冲突',f=>f.result={winner:1,reason:'timeout',tick:1}],
  ['缺失字段',f=>delete f.memory],['未知移动',f=>f.movementVersion=3],
  ['未知战报',f=>f.version=12],['伪伤害',f=>f.events.push([1,'strike',1,7,20])]
]) await test('合成拒绝 · '+name,async()=>{
  const f=frames([column(0,[0])])
  change(f)
  await assert.rejects(openObject(f),e=>{
    failures.push({synthetic:true,name,...e.detail})
    return e.detail?.quality==='failed'&&e.detail.path.startsWith('/')
  })
})
await test('合成拒绝 · 赛事积分、戳、JSON 损坏',async()=>{
  const damaged=structuredClone(raw[0])
  damaged.table[0].points++
  await assert.rejects(openObject(damaged),/table/)
  damaged.rows[0].hashes.pop()
  await assert.rejects(openObject(damaged),/hashes/)
  await assert.rejects(openBytes(new TextEncoder().encode('{"private_secret"')),e=>!e.message.includes('private_secret'))
})
await test('CLI · 原件和已有文件不可覆盖',async()=>{
  const args=['summary',inputs[1].path,'--json','--out']
  assert.throws(()=>run([...args,inputs[1].path]),/out/)
  await assert.rejects(run([...args,inputs[2].path]),e=>e.code==='EEXIST')
  assert.throws(()=>oo.query('events',{from:7,to:6}))
  assert.throws(()=>oo.query('unit',{unit:101}))
})
// Supplemental review. All contradictory inputs stay in memory.
const reviewStart=log.length
async function rejectCopy(src,edit,path,pattern){
  const f=structuredClone(src)
  edit(f)
  await assert.rejects(openObject(f),e=>{
    eq(e.detail.path,path)
    assert.match(e.detail.issue,pattern)
    failures.push({synthetic:true,name:src.synthetic?'合成片段':'原件内存变体',...e.detail})
    return true
  })
}
await test('归零 · DD 80 号延后死亡及 dead 仍须拒收',async()=>{
  const a=dd.query('unit',{unit:80,tick:2214})
  eq(a.saved.firstZero.person,{tick:2214,ref:'/events/1383'})
  eq(raw[2].events[1384].slice(0,3),[2214,'death',80])
  await rejectCopy(raw[2],f=>f.events[1384][0]=f.units[80].dead=2215,'/units/80/dead',/2214.*2215.*2215/)
})
await test('归零 · OO 10 号马致命伤提前，退出、落马、起身错步',async()=>{
  const a=oo.query('unit',{unit:46,tick:327})
  eq(a.saved.firstZero.mount,{tick:327,ref:'/events/231'})
  eq([a.saved.unit.fall,a.saved.unit.up,a.saved.unit.dead],[327,357,524])
  await rejectCopy(raw[1],f=>f.events[231][0]=326,'/mounts/10/dead',/326.*327.*327/)
  await rejectCopy(raw[1],f=>f.mounts[10].exit++,'/mounts/10/exit',/退出/)
  await rejectCopy(raw[1],f=>f.units[46].fall++,'/units/46/fall',/落马/)
  await rejectCopy(raw[1],f=>f.units[46].up++,'/units/46/up',/起身/)
})
await test('归零 · 人马同亡、坐骑同步过量与活马离场',async()=>{
  const f=frames([])
  Object.assign(f.units[4],{hp:0,dead:1,mounted:false})
  Object.assign(f.mounts[0],{hp:0,dead:1,exit:1})
  f.result={tick:1,winner:1,reason:'commander'}
  f.events=[[1,'cut',5,4,150],[1,'cut-mount',6,4,0,null,null,70],[1,'cut-mount',7,4,0,null,null,8],
    [1,'mount-down',4],[1,'death',4],[1,'end',1,'commander']]
  const a=(await openObject(f)).query('unit',{unit:4})
  eq(a.saved.firstZero,{person:{tick:1,ref:'/events/0'},mount:{tick:1,ref:'/events/1'}})
  eq([a.saved.unit.fall,a.received.mount.loss,a.received.mount.over],[0,66,12])
  await rejectCopy(f,x=>x.units[4].fall=1,'/units/4/fall',/落马/)
  const b=oo.query('unit',{unit:49,tick:2076}).saved
  eq([b.mount.exit,b.mount.loose,b.firstZero.mount.quality,b.unit.dead],[2076,2076,'none',2076])
  await rejectCopy(raw[1],x=>{x.mounts[x.units[49].mount].loose=0},'/mounts/'+b.mount.id+'/exit',/离场/)
})
await test('归零 · 同步退出不能早于结算，落马不能先于倒马',async()=>{
  await rejectCopy(loss(),f=>f.events.splice(1,2,f.events[2],f.events[1]),'/events/1',/早于/)
  await rejectCopy(raw[1],f=>f.events.splice(232,2,f.events[233],f.events[232]),'/events/232',/倒马/)
  await rejectCopy(loss(),f=>f.events.push([4,'strike',7,0,2]),'/events/3',/晚于/)
})
await test('归零 · 同步人员过量和射手死亡后到达的箭',async()=>{
  const f=loss()
  f.events.splice(2,0,[4,'strike',7,0,20])
  f.events.unshift([1,'fire',0,6])
  f.events.push([7,'arrow',0,6,9])
  f.units[6].hp-=9
  const a=(await openObject(f)).query('unit',{unit:0})
  eq(a.saved.firstZero.person,{tick:4,ref:'/events/2'})
  eq([a.received.person.loss,a.received.person.over,a.dealt.person.loss],[110,35,9])
  await rejectCopy(f,x=>x.events.at(-1)[1]='strike','/events/5/2',/.+/)
})
await test('反馈 · 到位接战并存，受阻分别与两者互斥',async()=>{
  const g=gp.query('group',{tick:260,team:0,column:3}).columns[0].direct
  eq([g.arrived,g.engaged,g.blocked,g.status],[1,1,0,'engaged'])
  await rejectCopy(raw[3],f=>f.decisions[26].groups[1].blocked=1,'/decisions/26/groups/1/blocked',/互斥/)
  for(const engaged of [0,1]) await rejectCopy(frames([column(0,[0])]),f=>{
    Object.assign(f.decisions[0].groups[0],{arrived:1-engaged,engaged,blocked:1,status:engaged?'engaged':'blocked'})
  },'/decisions/0/groups/0/blocked',/互斥/)
})
await test('反馈 · 接战优先、守位到位、进攻到位仍 moving、受阻优先于移动',async()=>{
  const f=frames([column(0,[0]),column(1,[1],{mode:'attack',status:'moving'}),
    column(2,[2],{arrived:0,blocked:1,status:'blocked'})])
  await openObject(f)
  for(const [i,wrong] of ['moving','arrived','moving'].entries())
    await rejectCopy(f,x=>x.decisions[0].groups[i].status=wrong,'/decisions/0/groups/'+i+'/status',/预期/)
  await rejectCopy(raw[3],x=>x.decisions[26].groups[1].status='arrived','/decisions/26/groups/1/status',/engaged/)
})
await test('覆盖 · 真实零值、无匹配、不适用',()=>{
  const r=example(1,'events',{attacker:46,type:'fire'},'仅筛选发射事件时，所选记录的命中统计为零')
  eq([r.coverage.extent,r.coverage.quality,r.coverage.count,r.hits.person.loss],['full','observed',2,0])
  const a=oo.query('unit',{unit:0,tick:0})
  eq(a.exitEvidence.quality,'notApplicable')
  eq(oo.query('unit',{unit:46,tick:326}).exitEvidence.quality,'none')
  const b=oo.query('group',{tick:327})
  eq([b.coverage.extent,b.coverage.count,b.coverage.quality],['full',0,'none'])
  assert.throws(()=>oo.query('events',{tick:9,from:10}))
})
for(const ended of [false,true]){
  const reason=ended?'exited':'notCollected', t=ended?2076:1
  const cases=[['unit',{unit:ended?46:4}],['events',{}],['group',{}]]
  await test('覆盖 · 完全超界 '+reason,async()=>{
    const src=ended?oo:await openObject(frames([]))
    for(const [view,filter] of cases){
      const q={...filter,from:t+1,to:t+4}
      const a=ended?example(1,view,q,'终局后 '+view):src.query(view,q)
      const c=a.coverage
      eq([c.extent,c.observed,c.quality,c.count.quality],['outside',null,reason,reason])
      const keys=view==='unit'?['received','dealt','exitEvidence','context']:view==='events'?['hits']:[]
      for(const k of keys) eq(a[k],c.beyondSave)
      if(view==='unit') eq(c.assignments.quality,reason)
      assert(markdown(a).includes('实际统计区间 无'))
      assert(!markdown(a).includes('"loss":0'))
    }
    eq(src.query('events',{tick:t+1}).hits.quality,reason)
  })
  await test('覆盖 · 部分截断 '+reason,async()=>{
    const src=ended?oo:await openObject(frames([column(0,[0])]))
    for(const [view,filter] of cases){
      const q={...filter,from:t-1,to:t+2}
      const a=ended?example(1,view,q,'跨终局 '+view):src.query(view,q)
      const c=a.coverage
      eq([c.extent,c.quality,c.beyondSave.quality],['partial','partial',reason])
      eq(c.requested,{from:t-1,to:t+2})
      eq(c.observed,{from:t-1,to:t})
      eq(c.count,src.query(view,{...q,to:t}).coverage.count)
      if(view==='unit') eq(a.exitEvidence.quality,reason)
      if(view==='events'&&ended) assert(a.hits.person.loss>0)
      assert(markdown(a).includes('实际统计区间 '+(t-1)+'–'+t))
    }
    const b=src.query('events',{from:t,to:t+1,type:'fire'})
    eq([b.coverage.matches,b.coverage.quality,b.hits.mount.loss],['none','partial',0])
  })
}
await test('成员 · 327 步背景与保存态分离，330 拍不倒填',()=>{
  const a=oo.query('unit',{unit:46,tick:327})
  eq([a.context.tick,a.context.column,a.context.ref,a.context.outsideWindow],[320,5,'/decisions/32/groups/5',true])
  eq([a.assignments.length,a.coverage.count,a.events.length],[0,3,3])
  eq([a.saved.tick,a.saved.unit.hp,a.saved.unit.dead,a.historicalState.quality],[2076,0,524,'notCollected'])
  assert(!('dead' in a.identity)&&!('hp' in a.identity))
  assert(markdown(a).includes('仅保存步 2076'))
  const b=example(1,'unit',{unit:46,tick:330},'决策拍与首次可能执行分开')
  eq([b.context.column,b.assignments[0].column,b.assignments[0].firstPossible],[5,37,331])
  eq(oo.query('unit',{unit:46,tick:331}).context.column,37)
})
await test('成员 · 初态、未获令、死亡当步及退出后',async()=>{
  const a=await openObject(frames([column(0,[0])],[]))
  eq(a.query('unit',{unit:0,tick:0}).context.quality,'notApplicable')
  eq(a.query('unit',{unit:0,tick:1}).context.tick,0)
  const c=a.query('unit',{unit:0,tick:11}).context
  eq([c.state,c.ref,c.tick],['unassigned','/decisions/1',10])
  const b=await openObject(loss())
  eq(b.query('unit',{unit:0,tick:4}).context.column,0)
  for(const tick of [5,11]){
    const e=b.query('unit',{unit:0,tick}).context
    eq([e.quality,e.tick,e.ref],['exited',4,'/events/2'])
  }
})
await test('成员 · 背景、归零与覆盖副本隔离',()=>{
  const read=()=>oo.query('unit',{unit:46,tick:327})
  const a=read(),b=read()
  a.context.column=37
  a.saved.firstZero.mount.tick=0
  a.coverage.observed.to=400
  oo.query('group',{unit:46,tick:330})
  eq(read(),b)
})
const supplemental=log.length-reviewStart
await test('CLI · JSON、Markdown 和 API 逐例一致',async()=>{
  for(const sample of samples){
    const {source,view,filters,output}=sample
    const args=[view,source,...Object.entries(filters).flatMap(([k,v])=>['--'+k,String(v)])]
    eq(await run(args),markdown(output))
    eq(await run([...args,'--json']),pack(output))
  }
  eq(await run(['export',inputs[0].path]),JSON.stringify(cup.query('export'))+'\n')
  eq(await run(['team',inputs[1].path,'--team','0']),markdown(oo.query('team',{team:0})))
  eq(await run(['inspect',inputs[0].path]),markdown(cup.query('inspect')))
  assert((await run(['--help'])).includes('--victim'))
})
await test('实际记录 · 发射与命中分离，失马后成员连续',()=>{
  const r=oo.query('unit',{unit:46})
  const fire=r.events.find(e=>e.actor===46 && e.type==='fire')
  assert(Number.isInteger(fire.designated)&&!Object.hasOwn(fire,'victim'))
  eq(r.assignments.find(x=>x.tick===330).id,46)
  eq(oo.query('events',{attacker:46,type:'fire'}).events.length,2)
  eq(r.identity.mount,10)
  eq(r.saved.unit.dead,524)
})
await test('合成 · 在途对象仅在保存态，保存之后无事件',async()=>{
  const f=frames([])
  f.events=[[1,'fire',0,6]]
  f.arrows=[{id:0,start:1,end:6,sx:0,sz:0,x:1,z:1}]
  const d=await openObject(f)
  eq(d.query('export').saved.arrows,f.arrows)
  eq(d.query('events',{victim:6}).events,[])
  eq(d.query('events',{from:2,to:6}).coverage.quality,'notCollected')
})
await test('合成 · 内容身份与原字节、旧动作取消与装备取消分开',async()=>{
  const f=frames([])
  f.events=[[1,'kit-cancel',0]]
  const a=await openObject(f)
  const b=await openBytes(new TextEncoder().encode(pack(f)))
  assert.notEqual(a.query().source.sha256,b.query().source.sha256)
  eq(a.query().info.players,b.query().info.players)
  eq(a.query().source.origin,'object-json-not-original')
  eq(a.query('events').events[0].type,'kit-cancel')
  assert.throws(()=>a.query('inspect',{fileId:'mismatch'}))
})
await test('依赖 · 受控加载器拒绝白名单外模块',async()=>{
  await assert.rejects(import('node:url'),/Blocked outside/)
  for(const f of audit().names){
    const src=readFileSync(new URL(f,import.meta.url),'utf8')
    if(f!=='verify.mjs') assert(!/\b(?:init|step|finish|restore|replayMatch|tournament|pair)\s*\(/.test(src))
  }
})
const after=snapshot()
await test('五份原件 SHA-256 前后一致',()=>eq(after,initial))
stats.forEach((s,i)=>s.shaAfter=after[i])
const pass=log.filter(t=>t.ok).length
const report={node:process.version,platform:process.platform,arch:process.arch,analysisOnly:true,
  pass,failed:log.length-pass,original:log.length-supplemental,supplemental,samples:samples.length,log,stats,dependencyCheck:audit()}
console.log(pack(report))
if(pass!==log.length) process.exitCode=1
else if(dir) {
  mkdirSync(dir)
  const write=(file,v)=>writeFileSync(join(dir,file),v,{flag:'wx'})
  write('verification.json',pack(report))
  write('samples.json',pack(samples))
  write('samples.md','# 静态复盘选例\n\n'+samples.map(s=>'## '+s.label+'\n\n`'+s.source+'`\n\n'+
    markdown(s.output).replace(/^# .*\n/,'').replace(/^## /gm,'### ')).join('\n---\n\n'))
  write('rejections.json',pack(failures))
}
