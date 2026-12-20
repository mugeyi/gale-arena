import assert from 'node:assert/strict'
import {readFileSync,mkdirSync,writeFileSync,readdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
const dir=resolve(process.argv[2]??'.work/combat-final-rig-1797681751192')
const {meta,hash,read,sha}=await import(pathToFileURL(join(dir,'combat-lab/trial/identity.mjs')))
const src=import.meta.dirname
const bake=readFileSync(join(process.argv[3]??'.experiments/closing-bake-1797681766748','tracks.json'))
const ref=JSON.parse(bake)
assert.equal(ref.rig,meta.build)
assert.equal(ref.keys,hash(ref.data))
// The first sample predates support for the second source fingerprint.
if(ref.script==='e7dd99730cdecd0131b24cefcf1e1bacc17f4673010f229828c6661e3a3c3fc5'){
  assert.equal(ref.keys,'e9e163ab7911ddbfc35e2aab18654757acdf020c1e11cf78a303d862e2c335c5')
  assert.equal(ref.source,'c6153ac904ec6ce920d90e3477bd5ea0cc7aa667f7525d5665f6286dcf17d011')
}else assert.equal(ref.script,sha(readFileSync(join(src,'bake.mjs'))))
assert.equal(ref.engine,meta.base.engine)
assert.equal(ref.source,meta.base.build)
const target=resolve('.work','combat-final-'+Date.now())
const files={},edits=new Map()
function edit(f){
  assert(!edits.has(f),f)
  const unit={text:read(f).toString().replaceAll('\r',''),
    sub(a,z){
      assert.equal(unit.text.split(a).length,2,f+' anchor '+a)
      unit.text=unit.text.replace(a,()=>z)
      return unit
    },
    add(text){unit.text+='\n'+text+'\n';return unit}}
  edits.set(f,unit)
  return unit
}
const lab=f=>edit('combat-lab/'+f)
const pages=['options','keys','paths','decision','layouts']
lab('trial/server.mjs').sub('??5198','??5200')
 .sub('const manifest={',"for(const name of "+JSON.stringify(pages)+")put('combat-lab/converge/'+name+'.js')\n  const manifest={")
lab('trial/identity.mjs').sub('field-trial/7','field-trial/8').sub("'balance-'+label","'closing-'+label")
lab('trial/rules.js').add("import {variants8,names8} from '../converge/options.js'\nObject.assign(variants,variants8(variants.H))\nObject.assign(labels,names8)")
edits.get('combat-lab/trial/rules.js')
 .sub("if(d<=1.09){clip=6;mode='press'}","if(d<=1.09&&opt.balance?.space&&u.pressScreen===v.id){clip=4;mode='compact'}\n        else if(d<=1.09){clip=6;mode='press'}")
 .sub('delete u.parry','delete u.parry\n  if(opt.balance?.space)delete u.pressScreen')
lab('trial/cases.js').add("import {closingCases} from '../converge/layouts.js'\nclosingCases(trials)")
lab('trial/run.js').sub('version:variants[key].balance?', "version:variants[key].closing?'trial/8':variants[key].balance?")
lab('fit/edge.js').add("import {data} from '../converge/keys.js'")
 .sub('function pose(k,t)','function pose(k,t,latest=false)').sub('rows=bevels[k]','rows=latest?data.arms[k]:bevels[k]')
 .sub('...bevels[s.clip][cell]','...(s.fit.latest?data.arms:bevels)[s.clip][cell]')
 .sub('=bevels[s.clip][cell]','=(s.fit.latest?data.arms:bevels)[s.clip][cell]')
 .sub('pose(s.clip,time)','pose(s.clip,time,s.fit.latest)').sub('pose(s.clip,t)','pose(s.clip,t,s.fit.latest)')
lab('fit/shape.js').add("import {data} from '../converge/keys.js'\nimport {sample} from '../converge/paths.js'")
 .sub('=local(s.clip,age)',"=s.fit.latest?[sample(s.clip,age,'base'),null,sample(s.clip,age,'tip')]:local(s.clip,age)")
 .sub('fine(k,age)','fine(k,age,s.fit.latest)')
 .sub('posture(v,t,raised=true)','posture(v,t,raised=true,latest=false)')
 .sub('ready=keys.idle','ready=latest?data.guards.guard:keys.idle')
 .sub('walk[i],run[i]','walk[i],latest?data.guards.move[i]:run[i]')
 .sub("p=local(s.clip,age,'shield')","p=latest?sample(s.clip,age,'disc'):local(s.clip,age,'shield')")
 .sub('!b.trial.fit.rest)','!b.trial.fit.rest,b.trial.fit.latest)')
 .sub('=local(k,age).map(p.world)',"=(k===6&&s.fit.latest?sample(6,age,'disc'):local(k,age)).map(p.world)")
// R5 already budgets 4 cm of movement at planning time. Check the same
// clearance at contact for the shaft and point passing friendly infantry.
edits.get('combat-lab/fit/shape.js')
 .sub('body:body(q),shield,centre','body:s.fit.clearance&&s.clip>=7&&v.team===u.team?{...body(q),r:.275}:body(q),shield,centre')
lab('fit/lanes.js').add("import {data} from '../converge/keys.js'")
 .sub('function hold(clip,grip){','function hold(clip,grip,latest=false){')
 .sub('=keys.clips[clip][6].path','=latest?[data.arms[clip][24].base,null,data.arms[clip][24].tip]:keys.clips[clip][6].path')
 .sub('-heading:0','-heading:latest?Math.max(-.13,Math.min(.13,Math.asin((.15-hand[2])/(tip*Math.hypot(axis[0],axis[2])))-heading)):0')
 .sub('if(!picks.length)return info','if(!picks.length)return info\n  if(fit.latest&&u.k===1)for(const p of picks)Object.assign(p,hold(p.clip,p.grip,true))')
 .sub('keys.clips[s.clip][6].path[2][0]-predicted+.03)))','(s.fit.latest?data.arms[s.clip][24].tip[0]:keys.clips[s.clip][6].path[2][0])-predicted+.03)),s.fit.latest)')
 .sub('function screen(u,v,live)','function screen(u,v,live,latest)')
 .sub('q.world(keys.idle[0])','q.world(latest?data.guards.guard[0]:keys.idle[0])')
 .sub('if(clear>=0)index=clear','if(clear>=0)index=clear\n      else if(u.retryClip&&u.k===1&&picks[0].clip===u.retryClip){\n        // A second attempt through the same congested channel must still pass all collisions.\n        const other=picks.findIndex(p=>p.clip===7+(u.retryClip-6)%3)\n        if(other>0)index=other\n        else if(picks.length>1)index=1\n      }')
 .sub('Object.assign(s,picks[index])','if(u.retryClip)delete u.retryClip\n  Object.assign(s,picks[index])')
 .sub('others=screen(u,v,live)','others=screen(u,v,live,fit.latest)')
lab('flight/actions.js').sub('if(mode===\'charge\')','if(opt.latest)s.latest=true\n  if(mode===\'charge\')')
lab('flight/space.js').add("import {sample} from '../converge/paths.js'")
 .sub('=line(s.key,t-s.end).map(p.world)',"=(s.latest&&s.key.startsWith('foot')?['base','tip'].map(f=>sample(+s.key.slice(4),t-s.end,f)):line(s.key,t-s.end)).map(p.world)")
 .sub('p[1]+=v.rise*f*(1-f)','p[1]+=v.rise*f*(1-f)\n  if(v.departure&&t<a.start+1)return mix(p,v.departure,Math.min(1,a.start+1-t))')
lab('flight/air.js').add("import {depart} from '../converge/paths.js'")
 .sub("note(b,u,s,'release',","if(o.latest)depart(a,u,yaw,pace)\n  note(b,u,s,'release',")
lab('balance/balance.js').add("import {arrivals,remember} from '../converge/decision.js'")
 .sub('const count=new Map()','const ledger=opt.timed&&opt.reserve?arrivals(b,live):null\n  const count=new Map()')
 .sub('if(a.flight)add','if(!ledger&&a.flight)add').sub('if(u.wind&&u.field','if(!ledger&&u.wind&&u.field')
 .sub('const due=w=>opt.reserve','const due=w=>ledger?ledger.full(u,w):opt.reserve')
 .sub('    add(best.id)','    if(ledger)ledger.book(u,best)\n    else add(best.id)')
 .sub('factor=u.mounted?.84:.74','factor=opt.disperse?(u.mounted?.93:.90):u.mounted?.84:.74')
 .sub('const ready=Math.max(u.animEnd+10',"if(opt.space&&n.code!=='lost'){remember(b,u,n);continue}\n    const ready=Math.max(u.animEnd+10")
 .sub("const draw=s.mode==='shoot'","const draw=s.mode==='shoot'\n    if(opt.commit&&draw&&hit.damage<24&&b.tick===s.end-1)continue")
edits.get('combat-lab/balance/balance.js').add("import {rememberLane} from '../converge/decision.js'")
 .sub('if(!opt.shock)return','if(opt.space)rememberLane(b)\n  if(!opt.shock)return')
edits.get('combat-lab/fit/lanes.js').add("import {familiar} from '../converge/decision.js'")
 .sub('let index=0','let index=0\n  const last=b.trial.balance?.space?familiar(b,u,v):null')
 .sub('if(clear>=0)index=clear','if(clear>=0)index=clear\n      else if(last&&picks.some(p=>p.clip===last))index=picks.findIndex(p=>p.clip===last)')
edit('sim.js').add("import {waiting} from './combat-lab/converge/decision.js'")
 .sub('if(choices)target=balance.select',"if(b.trial?.balance?.space&&waiting(b,u,target))return\n    if(choices)target=balance.select")
 .sub('if (closing > 0 && d - (Math.min(16.4, closing) * 2) / hz <= reach + 0.07) aim = true',
   'const delta = Math.min(16.4, closing) / hz\n    const forwardMount = b.trial?.balance?.mounted && target.mounted && Math.abs(Math.cos(towards(target, u) - target.before)) >= .62\n    if (closing > 0 && (d - delta * 2 <= reach + 0.07 || (forwardMount && d - delta <= 4.05))) aim = true')
 .sub('u.fast && u.level >= 9 ? 2 : 4','u.fast && u.level >= 9 ? (b.trial?.balance?.mounted && target.mounted ? 3 : 2) : 4')

lab('balance/board.js').sub('const words={assign:',"const words={wait:()=> '等候 '+actor(n.by)+' 让开 · 最晚 '+n.until+' 步复查',assign:")
lab('trial/view.js').add("import {names8} from '../converge/options.js'")
 .sub("l='G',r='H'","l='H',r='I'").sub("LAB 07","LAB 08")
 .sub("['G','H','A','F','V',","['H','I','G','A','F','V',...Object.keys(names8).filter(k=>k!=='I'),")
 .sub("['loftLine','抛射越阵','G','H'],['battle','阵前射界','G','H'],['lowVolley','齐射分配','pile','H'],",
      "['loftLine','越阵箭路','H','I'],['battle','远程输出','oldSpread','I'],['twoRanks','分批齐射','oldGroup','I'],")
 .sub("['drawHit','受击撤射','steady','H'],['lateHeavy','锁向保护','brittle','H'],['shiftRow','枪盾错列','G','H'],",
      "['drawHit','受击撤射','H','I'],['pinch','离弦保护','oldBreak','I'],['closeFiles','纵列受阻','oldGap','I'],")
 .sub("['lineCav','冲锋收益','lightRide','H'],['braceCav','拒马','G','H'],['allFive','五兵合战','G','H']",
      "['horseFront','迎骑开窗','oldRide','I'],['braceCav','拒马','H','I'],['allFive','五兵合战','H','I']")
 .sub("Number(b.group==='第七轮专项')-Number(a.group==='第七轮专项')","priority(b)-priority(a)")
 .add("function priority(item){return item.group==='第八轮验收'?2:Number(item.group==='第七轮专项')}")
lab('trial/index.html').sub('第七轮　／　五兵种协同','第八轮　／　接入前验收')
 .sub('G 为第六轮。H 试验射界、抛射、瞄准校正、分配齐射、受击打断与受阻恢复。','H 为第七轮。I 按当前动作重采轨迹，调整散布、齐射到达窗口、离弦前保护、密阵等待和迎骑起手。G 为第六轮。')
lab('balance/audit.mjs').add("import {follow} from '../converge/audit.js'")
 .sub('const notes=[],sign=', 'const extra=follow()\n  const notes=[],sign=')
 .sub('    step(b)','    extra.before(b)\n    step(b)\n    extra.after(b)')
 .sub('return {stats,signatures,','return {extra:extra.finish(notes,b.events,b),stats,signatures,')
mkdirSync(target)
function put(name,bytes){
  const path=join(target,name)
  mkdirSync(join(path,'..'),{recursive:true})
  writeFileSync(path,bytes,{flag:'wx'})
  files[name]=sha(bytes)
}
for(const f of Object.keys(meta.files))put(f,edits.get(f)?.text??read(f))
for(const f of readdirSync(src).sort())if(f.endsWith('.js')||f==='study.mjs')put('combat-lab/converge/'+f,readFileSync(join(src,f)))
put('combat-lab/converge/keys.js','export const data='+JSON.stringify(ref.data)+'\n')
const seal={...meta,format:'field-trial/8',rig:meta.build,trajectory:ref.keys,bake:sha(bake),
  generator:sha(readFileSync(import.meta.filename)),files,build:hash(files)}
writeFileSync(join(target,'trial.json'),JSON.stringify(seal,null,2),{flag:'wx'})
console.log(target)
console.log(seal.build,Object.keys(files).length)
