import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {root,r3,meta,motion,read,sha,hash,runner} from './where.mjs'
import {snapshot} from '../serve.mjs'
assert.equal(root,r3)
const current=snapshot().manifest
assert.equal(current.engine,meta.base.engine)
assert.equal(current.build,meta.base.build)
const copy=new Map(Object.keys(meta.files).map(f=>[f,read(f)]))
function edit(path,edits,tail=''){
  let code=copy.get(path).toString()
  for(const [a,z] of edits){
    assert.equal(code.split(a).length,2,path+' '+a)
    code=code.replace(a,()=>z)
  }
  copy.set(path,code+tail)
}
const lab=(file,...args)=>edit('combat-lab/'+file,...args)
for(const f of ['options','room','tactics','cases']){
  const path='combat-lab/release/'+f+'.js'
  assert(!copy.has(path))
  copy.set(path,readFileSync(path))
}
lab('trial/identity.mjs',[['field-trial/9','field-trial/10'],["'joint-'","'release-'"]])
lab('trial/run.js',[['version:variants[key].joint?', "version:variants[key].test?'trial/10':variants[key].joint?"]])
lab('trial/rules.js',[],`
import {options as branch10,names as names10} from '../release/options.js'
Object.assign(variants,branch10(variants.J))
Object.assign(labels,names10)
`)
lab('trial/cases.js',[],`
import {extend as ten} from '../release/cases.js'
ten(trials)
`)
lab('fit/actions.js',[
  ['const steps=s=>s.clip<6&&s.fit.edge?8:2','const steps=s=>s.clip<6&&s.fit.edge?8:(s.fit.substeps??2)']
])
lab('flight/close.js',[
  ["const n=b.trial.joint?.fine?16:", "const n=s.mode==='pike'&&b.trial.test?b.trial.test.n:b.trial.joint?.fine?16:"],
  ['u.setTicks=(u.braced||','u.setTicks=(u.braced||b.trial.test?.wall&&pairReady(u,live)||'],
  ['    if(u.setTicks<b.trial.field.delay','    if(b.trial.test?.wall)retain(b,u)\n    if(u.setTicks<b.trial.field.delay']
],`\nimport {pairReady,retain} from '../release/tactics.js'\n`)
lab('fit/lanes.js',[
  ['d<=1.2&&u.stalled?.to===v.id&&s.clip!==6','(b.trial.test?.room?d<=(v.mounted?1.55:1.31):d<=1.2&&u.stalled?.to===v.id)&&s.clip!==6'],
  ['      Object.assign(info,{examined,index})',`      if(b.trial.test?.room&&(clear<0||u.stalled?.to===v.id)){
        const before=index
        index=choose(u,v,live,p,s,picks,index,b.tick)
        info.checked=true
        info.revised=before!==index
        while(examined.length<=index)examined.push({...picks[examined.length],coarse:false})
      }
      Object.assign(info,{examined,index})`]
],`\nimport {choose} from '../release/room.js'\n`)
lab('joint/space.js',[['b.tick+(u.mounted?14:18)','b.tick+(b.trial.test?.retry??(u.mounted?14:18))']])
edit('sim.js',[
  ['  const choices=b.trial?.balance?', '  if(b.trial?.test?.wall)readyLine(b,live)\n  const choices=b.trial?.balance?'],
  ['  let da = wrap(face - u.a),',`  if(u.watch&&b.trial?.test?.wall){face=u.watch.axis;left=0;aim=false}
  let da = wrap(face - u.a),`],
  ['  if (u.k === 4 && !m) u.look =','  if(b.trial?.test?.step)adjust(b,u,live)\n  if (u.k === 4 && !m) u.look ='],
  ['  if(b.trial?.balance)balance.aftermath(b,live,firstDamage)','  if(b.trial?.balance)balance.aftermath(b,live,firstDamage)\n  if(b.trial?.test)exchange(b)']
],`\nimport {readyLine,adjust,exchange} from './combat-lab/release/tactics.js'\n`)
lab('balance/board.js',[
  ['const words={holdFire:',"const words={watch:()=> '来骑接近 · 预备列枪',sidestep:()=> '受阻后侧移',exchange:()=> '连续交手 · 再动 '+n.ready+' 步',holdFire:"]
])
lab('trial/server.mjs',[
  ['??5202','??5204'],["  put('human-motion/joint/movement.js')",`  for(const name of ['options','room','tactics','cases'])put('combat-lab/release/'+name+'.js')
  put('human-motion/joint/movement.js')`]
])
lab('trial/index.html',[
  ['第九轮　／　动作与判定联合验收','第十轮　／　接入评审'],
  ['I 为第八轮对照。','J 为第九轮，K 对照细分、选路、连续交手和提前列枪。I 为第八轮对照。']
])
const before=copy.get('combat-lab/trial/view.js').toString()
lab('trial/view.js',[
  ["l='I',r='J'","l='J',r='K'"],
  ["['I','J','H','G','A','F','V',","['J','K','I','H','G','A','F','V',...Object.keys(names10).filter(k=>k!=='K'),"],
  [before.slice(before.indexOf('const examples='),before.indexOf('const modes=')),`const examples=[
  ['bash10','盾击','two10','K'],['thrust10','枪尖','two10','K'],['closeFiles','密阵','gap10','K'],
  ['runWall10','接敌列枪','wall10','K'],['pairWall','驻守拒马','J','K'],['columnRide','冲锋','ride10','K'],
  ['shutLine','挡箭','free10','K'],['changeLance','换装落马','J','K'],['allFive','合战','J','K']
]
`]
],`\nimport {names as names10} from '../release/options.js'\n`)
const dir=resolve('.work','combat-release-'+Date.now()),files={}
mkdirSync(dir)
for(const [f,buf] of copy){
  mkdirSync(join(dir,f,'..'),{recursive:true})
  writeFileSync(join(dir,f),buf,{flag:'wx'})
  files[f]=sha(buf)
}
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
const manifest={...meta,format:'field-trial/10',motion:meta.build,prior:motion.previous,
  head:git('rev-parse','HEAD'),status:git('status','--short','--branch'),pack:runner['pack.mjs'],files,build:hash(files)}
writeFileSync(join(dir,'trial.json'),JSON.stringify(manifest,null,2),{flag:'wx'})
console.log(dir)
console.log(manifest.build)
