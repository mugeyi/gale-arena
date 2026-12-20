// Apply guarded substitutions only to bytes of the approved private rig.
// Every build has a new path. Existing evidence and open viewers are immutable.
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {mkdirSync,readFileSync as readFile,readdirSync,writeFileSync as write} from 'node:fs'
import assert from 'node:assert/strict'
const [root,table]=process.argv.slice(2).map(x=>resolve(x))
const {meta,read,hash,sha}=await import(pathToFileURL(join(root,'combat-lab/trial/identity.mjs')))
const sample=readFile(join(table,'observations.json')),raw=JSON.parse(sample)
const src=f=>readFile(join(import.meta.dirname,f))
assert.equal(meta.build,raw.rig)
assert.equal(raw.source,sha(src('sample.mjs')))
assert.equal(raw.fixtures,sha(src('fixtures.js')))
assert.equal(raw.table,hash(raw.keys))
assert.equal(meta.review,'96b330524204530ee091dba2611a6202439699071b4366f8069a1577db1d6346')
const batch=new Map(Object.keys(meta.files).map(f=>[f,read(f)]))
const lab=f=>'combat-lab/'+f
function change(path,edits,tail=''){
  let s=batch.get(path).toString()
  for(const [a,z] of edits){
    assert.equal(s.split(a).length,2,path+' anchor '+a)
    s=s.replace(a,()=>z)
  }
  batch.set(path,s+tail)
}
const edit=(f,...rest)=>change(lab(f),...rest)
for(const f of readdirSync(import.meta.dirname).sort())if(f.endsWith('.js'))batch.set(lab('joint/'+f),src(f))
batch.set(lab('joint/keys.js'),'export const keys='+JSON.stringify(raw.keys)+'\nexport const dismounted='+JSON.stringify(raw.dismounted)+'\n')
edit('trial/identity.mjs',[['field-trial/8','field-trial/9'],["'closing-'","'joint-'"]])
edit('trial/server.mjs',[['??5200','??5202'],['  const manifest=',`  for(const f of Object.keys(meta.files))if(f.startsWith('combat-lab/joint/')&&f.endsWith('.js'))put(f)
  const manifest=`]])
edit('trial/run.js',[['version:variants[key].closing?',`version:variants[key].joint?'trial/9':variants[key].closing?`]])
edit('trial/cases.js',[],`
import {addCases as extra} from '../joint/fixtures.js'
import {scenarios} from '../joint/scenarios.js'
extra(trials)
scenarios(trials)
`)
edit('flight/air.js',[
  ['  fire(b,u,v,target)',"  if(fire(b,u,v,target)===false)return miss('holdFire')"]
])
change('sim.js',[
  ['    if(choices)target=',`    if(b.trial?.joint?.yield&&lance&&u.run>=8&&giveWay(b,u,target,live))return
    if(choices)target=`],
  ['else if (v.hp) face = towards(u, v)',`else if (u.field?.mode==='mounted') face = u.field.axis??(towards(u,v)-.51)
      else if (v.hp) face = towards(u, v)`],
  ['  let n = hash(b.seed ^ Math.imul(509',`  if(b.trial?.joint?.line&&obstructed(b,u,v,mark,ticks))return false
  let n = hash(b.seed ^ Math.imul(509`],
  ['kind, Math.round(raw * factor)])','kind, Math.round(raw * factor),undefined,null,result.surface?{part:result.surface}:undefined])'],
  ['    if (!u.wind || --u.wind) continue',`    if(b.trial?.joint&&u.wind&&u.animEnd-u.pre+1>0)throw Error('missing path '+[b.tick,u.id,u.k,u.aim,u.kit])
    if (!u.wind || --u.wind) continue`]
],`\nimport {giveWay,obstructed} from './combat-lab/joint/space.js'\n`)
edit('converge/decision.js',[
  ["  if(n.code!=='ally'||n.hit?.who==null||u.mounted||u.k>1)return",`  const space=b.trial.joint?.space
  if((n.code!=='ally'&&!(space&&n.code==='screen'))||n.hit?.who==null||(!space&&(u.mounted||u.k>1)))return`],
  ['if(ally.team!==u.team||!ally.hp','if(!space&&ally.team!==u.team||!ally.hp'],
  ['const old=u.blockedBy','const old=u.blockedBy\n  if(old&&b.trial.joint?.space&&(old.kit!==u.kit||old.mount!==u.mounted||u.run>=8)){delete u.blockedBy;return false}'],
  ['u.blockedBy={id:ally.id','u.blockedBy={...(space?{kit:u.kit,mount:u.mounted}:{}),id:ally.id'],
  ['until:u.ready+20','until:u.ready+(space?pause(b,u,v,ally,n):20)'],
  ['!near(u,old.from)||!near(v,old.mark)||!near(ally,old.at)', '(b.trial.joint?.space?!aligned(u,v,ally,old):!near(u,old.from)||!near(v,old.mark)||!near(ally,old.at))']
],`\nimport {pause,aligned} from '../joint/space.js'\n`)
edit('fit/lanes.js',[
  ['const predicted=fit.lead&&u.k===1?Math.max(.88,d-closing(u,v,d)):d',`const side=fit.joint&&v.mounted?Math.abs(((u.x-v.x)*Math.cos(v.before)+(u.z-v.z)*Math.sin(v.before))/(d||1)):0
  const front=fit.joint&&v.mounted?.25+.54*side:0
  const predicted=fit.lead&&u.k===1?Math.max(.88,d-front-closing(u,v,d)):d`],
  ['function screen(u,v,live,latest){','function screen(u,v,live,latest,all){'],
  ['w===v||w.k>2','w===v||!all&&w.k>2'],
  ['const others=screen(u,v,live,fit.latest)','const others=screen(u,v,live,fit.latest,b.trial.joint?.space)'],
  ['    const wall=body(q)',`    if(all&&w.mounted){
      others.push({wall:{a:q.world([-.62,1.12,0]),b:q.world([.64,1.25,0]),r:.426},id:w.id})
      others.push({wall:{a:q.world([.58,1.31,0]),b:q.world([.94,1.66,0]),r:.246},id:w.id})
      continue
    }
    const wall=body(q)`],
  ['  let index=0',`  if(b.trial.joint?.space&&u.k===0&&d<=1.2&&u.stalled?.to===v.id&&s.clip!==6)
    picks.push({clip:6,mode:'press'})
  let index=0`],
  ["else if(!u.k&&s.mode==='press')","else if(!u.k&&(s.mode==='press'||b.trial.joint?.space&&u.stalled?.to===v.id))"]
])
edit('converge/audit.js',[['n.until<=n.tick+20','n.until<=n.tick+(b.trial.joint?.space?80:20)']])
edit('balance/board.js',[
  ['const words={wait:',"const words={holdFire:()=> '友军 '+actor(n.by)+' 占线 · 暂不放箭',yield:()=> '前骑 '+actor(n.by)+' 占道 · 减速',wait:"]
])
edit('flight/readout.js',[
  ['const modes={',"const modes={mounted:'主将骑斩',general:'主将步斩',longarm:'落马枪刺',soldier:'枪骑步剑',ranger:'弓骑步剑',"],
  ['const words={',"const words={holdFire:'射线被挡 · 收弓',"]
])
edit('trial/index.html',[['H 为第七轮。I 按当前动作重采轨迹，调整散布、齐射到达窗口、离弦前保护、密阵等待和迎骑起手。','I 为第八轮对照。J 增加主将、落马与换装后的接触，试验临射收弓、密阵等待、骑队让行及双人拒马。停射不消耗射序。'],['短握、拒马前送及骑剑校向沿用原动画。','金线表示判定位置。落马缩握、列枪偏转等仍待动作对齐。'],['第八轮　／　接入前验收','第九轮　／　动作与判定联合验收']])
const before=batch.get(lab('trial/view.js')).toString()
edit('trial/view.js',[
  ["l='H',r='I'","l='I',r='J'"],["['H','I','G','A','F','V',","['I','J','H','G','A','F','V',...Object.keys(names9).filter(k=>k!=='J'),"],
  ['f.receivers[0].shield?.rows','f.receivers.find(x=>x.shield)?.shield?.rows'],
  ["const text=modes[n.mode]+' '+desc+extra","const text=modes[n.mode]+' '+desc+(hit?.zone==='mount'?' · 马身':hit?.zone==='neck'?' · 马颈':hit?.zone==='rider'?' · 骑手':'')+extra"],
  ['t+(ms-last)*.02','t+Math.max(0,ms-last)*.02'],
  [before.slice(before.indexOf('const examples='),before.indexOf('const modes=')),`const examples=[
  ['captainCut','主将骑斩','I','J'],['captainFoot','落马步斩','I','J'],['changeLance','换装失马','I','J'],
  ['swordHorse','剑对骑','I','J'],['shutLine','友军挡箭','shot9','J'],['closeFiles','密阵重试','row9','J'],
  ['columnRide','骑兵让行','ride9','J'],['pairWall','双人拒马','wall9','J'],['allFive','五兵合战','I','J']
]
`]
],`\nimport {names9} from '../joint/options.js'\n`)
change('company.js',[["const pick = (period, names) => names[(u.id + Math.floor(Math.max(0, endTick) / period)) % names.length]",`const pick = (period, names) => {
    const f=u.field
    if(f&&f.reference9===endTick){
      if(f.mode==='mounted')return names[f.key.startsWith('mounted1')?1:f.key.startsWith('mounted2')?2:0]
      if(f.mode==='soldier'||f.mode==='ranger')return names[f.key.startsWith(f.mode+'1')?1:0]
    }
    return names[(u.id + Math.floor(Math.max(0, endTick) / period)) % names.length]
  }`]])
edit('cases.js',[['Object.assign(u,{x,z,a},options)','Object.assign(u,{x,z,a},structuredClone(options))'],['  return b\n','  return deploy(b,c,unseat,recover)\n']],`
import {deploy} from './joint/fixtures.js'
import {unseat,recover} from '../mounts.js'
`)
edit('infantry/fixtures.js',[['return {...input,red:flip',`const extra=input.captains?{captains:[...input.captains].reverse().map(row=>row?flip([[5,...row]])[0].slice(1):null)}:{}
  return {...input,...extra,red:flip`]])
edit('trial/rules.js',[
  ['if(u.k>1||v.k>2)', `const running=v.mounted&&(u.braced||u.setTicks||Math.hypot(v.vx,v.vz)>=3.5)
  if(u.k>1||(b.trial.joint?u.k===1&&running:v.k>2))`],
  ['return {v,block,factor}',"return {v,block,factor,...(b.trial.joint?{surface:block?'shield':hit.zone??'body'}:{})}"]
],`
import {names9,variants9} from '../joint/options.js'
Object.assign(variants,variants9(variants.I))
Object.assign(labels,names9)
`)
edit('fit/shape.js',[
  ['const receivers=others.map(v=>{',`const receivers=others.map(v=>{
    if(s.fit.joint&&v.k>=3){
      const r=silhouette(v,f),incoming=unit(sub(p.centre,r.centre))
      const shield=r.normal?{normal:r.normal,rows:r.parts.filter(a=>a.part==='shield')}:null
      return r.parts.filter(a=>a.part!=='shield').map(a=>({
        id:v.id,idx:v.idx,friend:v.team===u.team,zone:a.part,body:{...a,part:'body'},
        shield:!v.mounted||a.part==='rider'?shield:null,centre:r.centre,
        face:dot(r.forward,incoming),toward:shield?dot(r.normal,incoming):0
      }))
    }`],
  ['return {t,...pose,receivers,forward:', 'return {t,...pose,receivers:s.fit.joint?receivers.flat():receivers,forward:']
],`\nimport {silhouette} from '../flight/space.js'\n`)
edit('infantry/judge.js', [['lin(l.face,r.face,h.t)<=.31','lin(l.face,r.face,h.t)<=(l.zone?.71:.31)'],['const contact={code,t:when,who:l.id','const contact={...(l.zone?{zone:l.zone}:{}),code,t:when,who:l.id']])
edit('fit/actions.js',[
  ['v!==u&&v.k<=2&&','v!==u&&(s.fit.joint||v.k<=2)&&'],
  ['x.id===s.target).body','x.id===s.target&&(!h.zone||x.zone===h.zone)).body']
])
edit('fit/edge.js', ['f','a'].map(k=>[k+'.receivers.find(r=>r.id===h.who)',k+'.receivers.find(r=>r.id===h.who&&(!h.zone||r.zone===h.zone))']))
edit('flight/actions.js',[
  ['  delete u.field','  delete u.field\n  if(b.trial.joint&&u.stroke?.start===b.tick)return'],
  ['const start=b.tick,end=u.animEnd',`const delta=opt.joint?shift(mode,key):0
  const start=b.tick,end=u.animEnd+delta
  u.wind+=delta`],
  ['if(opt.latest)s.latest=true','if(opt.joint)s.reference9=u.animEnd\n  if(delta)s.reference=u.animEnd\n  if(mode==="longarm")s.pull=Math.min(1.42,Math.max(.56,3.05-Math.hypot(v.x-u.x,v.z-u.z)+(v.mounted?.76:0)))\n  if(opt.latest)s.latest=true']
],`\nimport {shift} from '../joint/contact.js'\n`)
edit('flight/space.js',[
  ['if(key.startsWith(\'foot\')){',`const extra=route(key,t)
  if(extra)return extra
  if(key.startsWith('foot')){`],
  ['const [hand,tip]=(s.latest', 'const [hand,tip,bevel]=(s.latest'],
  ['line(s.key,t-s.end)).map(p.world)','line(s.key,t-(s.reference??s.end))).map(x=>x&&p.world(x))'],
  ["const lance=s.mode==='charge'", "const lance=s.mode==='longarm'||s.mode==='charge'"],
  ['const axis=unit(sub(tip,hand))',`const axis=unit(sub(tip,hand))
  if(s.pull){
    const grip=add(tip,axis,-s.pull)
    tip.splice(0,3,...grip)
  }`],
  ['return {hand,blade,shaft:', 'return {hand,blade,bevel:bevel&&sub(bevel,mix(hand,tip,.5)),shaft:']
],`\nimport {route} from '../joint/contact.js'\n`)
edit('flight/close.js',[
  ['if(opt.wall&&!opt.oldPike',`if(opt.joint){
    const path=special(u,v)
    if(path)return path
  }
  if(opt.wall&&!opt.oldPike`],
  ['(v.k===3||v.k===4)','(v.k===3||v.k===4||opt.joint&&v.k===5)'],
  ["const limit=s.mode==='sabre'?", "const limit=s.mode==='longarm'?.085:s.mode==='sabre'?"],
  ['const n=4,group=',"const n=b.trial.joint?.fine?16:['mounted','general','soldier','ranger','longarm'].includes(s.mode)?8:4,group="],
  ["if(s.mode==='sabre'){","if(s.mode==='sabre'||s.mode==='mounted'){"],
  ["return {code:'contact',hit:best}","inspectEdge(best,a,z,n,v)\n      return {code:'contact',hit:best}"],
  ['return {kind,raw,penalty,data}', 'return {kind,raw:h.edge?Math.round(raw*h.edge.cap):raw,penalty,data}'],
  ["const [a,c]=line(rear?'doubleWait':'compact2Wait',-1)",`const [a,base]=line(rear?'doubleWait':'compact2Wait',-1)
  const c=u.cover?incline(a,base,u.cover.yaw):base`],
  ["    if(u.setTicks<b.trial.field.delay",`    if(b.trial.joint?.pair)aimWall(u,live)
    if(u.setTicks<b.trial.field.delay`],
  ['u.setTicks=u.braced&&','u.setTicks=(u.braced||b.trial.joint?.pair&&paired(u,live))&&']
],`
import {special,inspectEdge} from '../joint/contact.js'
import {paired,aimWall,incline} from '../joint/space.js'
`)
edit('fit/review.js',[
  ['f.receivers[0].shield&&p.two.shield','f.receivers[0].shield?.centre&&p.two.shield']
])
edit('flight/air.js',[
  ['  if(o.latest)depart(a,u,yaw,pace)',`  if(o.latest)depart(a,u,yaw,pace)
  if(o.joint&&u.k===4&&!u.mounted){
    const c=u.sign*Math.cos(u.look??u.a),s=u.sign*Math.sin(u.look??u.a)
    const [x,y,z]=dismounted
    a.flight.departure=[u.x+c*x-s*z,ground(u.x,u.z)+y,u.z+s*x+c*z].map(v=>quant(v,1e7))
  }`]
],`\nimport {ground} from '../../terrain.js'\nimport {dismounted} from '../joint/keys.js'\n`)
const dir=resolve('.work','combat-joint-'+Date.now()),files={}
mkdirSync(dir)
for(const [f,buf] of batch){
  mkdirSync(join(dir,f,'..'),{recursive:true})
  write(join(dir,f),buf,{flag:'wx'})
  files[f]=sha(buf)
}
const record={...meta,format:'field-trial/9',rig:meta.build,files,build:hash(files),
  parentTrajectory:meta.trajectory,observations:sha(sample),table:raw.table,
  trajectory:hash([meta.trajectory,raw.table,raw.dismounted]),pack:sha(readFile(import.meta.filename))}
write(join(dir,'trial.json'),JSON.stringify(record,null,2),{flag:'wx'})
console.log(dir)
console.log(record.build,record.trajectory)

