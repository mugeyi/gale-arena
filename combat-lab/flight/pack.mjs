import {readFileSync,readdirSync,mkdirSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {prior,base} from './bake.mjs'
import {page} from './page.mjs'
const root=fileURLToPath(new URL('../../',import.meta.url))
const dir=join(root,'.work','combat-flight-'+Date.now())
const sha=x=>createHash('sha256').update(x).digest('hex')
const hash=x=>sha(JSON.stringify(x))
const m=JSON.parse(readFileSync(join(root,base,'trial.json')))
assert.equal(m.build,prior)
assert.equal(hash(m.files),prior)
assert.equal(hash(m.base.files),m.base.build)
assert.equal(hash(m.base.engineFiles),m.base.engine)
assert.equal(m.node,process.version)
const bake=readFileSync(resolve(process.argv[2]??'.experiments/flight-bake-1797676521197/tracks.json'))
const source=JSON.parse(bake)
assert.equal(sha(bake),'4c4c43f03005080e19adf1153360ffaf1e9ce271e7788513a48a37bb51fd7357')
assert.equal(source.prior,prior)
assert.equal(source.script,sha(readFileSync(join(root,'combat-lab/flight/bake.mjs'))))
const old=readFileSync(join(root,'.experiments/fit-checks-1797674652355/cases.json'))
assert.equal(sha(old),'f2f305a8d51fb598b90a2c4c2cac662564ed5fe4429016c81eb59f90cbe5bfa7')
const R5=JSON.parse(old)
assert.equal(R5.meta.build,prior)
const files={}
mkdirSync(dir)
function put(f,bytes){
  assert(/^(?:[\w-]+\/)*[\w.-]+\.(?:js|mjs|css|html|json|md|glb)$/.test(f))
  const out=join(dir,f)
  mkdirSync(join(out,'..'),{recursive:true})
  writeFileSync(out,bytes,{flag:'wx'})
  files[f]=sha(bytes)
  assert.equal(sha(readFileSync(out)),files[f])
}
function edit(s,a,b){
  assert.equal(s.split(a).length,2,a)
  return s.replace(a,()=>b)
}
function inject(f,s){
  const sub=(a,b)=>{s=edit(s,a,b)}
  const tail=(a,b)=>sub(a,a+'\n'+b)
  if(f==='sim.js'){
    s="import * as field from './combat-lab/flight/actions.js'\n"+s
    sub('if (closest.braced && dmin < 2.66', 'if ((!b.trial?.field?.wall || b.trial.field.sector) && closest.braced && dmin < 2.66')
    sub('function fire(b, u, v) {','function fire(b, u, v, mark=v) {')
    sub('shotPoint(u, v, ticks / hz','shotPoint(u, mark, ticks / hz')
    tail('    if (b.trial) trial.begin(b, u, target, live)','    if (b.trial?.field) field.begin(b,u,target)')
    tail('  const verdicts = b.trial ? trial.resolve(b, live, shield) : null','  if (b.trial?.field) field.resolve(b,live,hits,verdicts,fire)')
    tail('  b.arrows = b.arrows.filter((a) => {','    if(a.flight)return field.advance(b,live,a,hits)')
    sub('kind, raw, penalty, arrow] of hits','kind, raw, penalty, arrow, contact] of hits')
    sub('b.mounts && receives(u, v, stats[u.k], arrow)','b.mounts && (contact ? field.horsePart(contact.part) : receives(u, v, stats[u.k], arrow))')
    sub("if ((!arrow ? verdicts?.get(u.id)?.block : undefined) ?? shield(v, x, z))","if (contact ? contact.part==='shield' : ((!arrow ? verdicts?.get(u.id)?.block : undefined) ?? shield(v,x,z)))")
    tail('  if (b.trial) trial.after(b, live, verdicts)','  if (b.trial?.field) field.after(b,live)')
    return s
  }
  // Display only. Same release blending, matching destination height.
  if(f==='art.js')sub('dy = ground(a.x, a.z) + 1 - h','dy = (a.flight?.end[1] ?? (ground(a.x, a.z) + 1)) - h')
  if(f==='combat-lab/timeline.js'){
    sub('arrows:b.arrows.concat(tails)','arrows:b.arrows.concat(tails.filter(a=>!(t>=a.stop)))')
  }
  if(f==='combat-lab/trial/identity.mjs'){
    sub('infantry-trial/5','field-trial/6')
    sub("'fit-'+label","'flight-'+label")
  }
  if(f==='combat-lab/trial/rules.js'){
    s+="\nimport {expand,titles as flightNames} from '../flight/options.js'\nObject.assign(variants,expand(variants.F))\nObject.assign(labels,flightNames)\n"
  }
  if(f==='combat-lab/trial/cases.js')s+="\nimport {append} from '../flight/layouts.js'\nappend(trials)\n"
  if(f==='combat-lab/trial/run.js'){
    sub('const hp=[],history=[]','const hp=[],history=[],mountHP=[]')
    tail('    hp.push(units)','    mountHP.push(b.mounts.map(m=>m.hp))')
    sub('return {input,key,tape,tails,log,notes,last:', 'return {input,key,tape,tails,log,notes,mountHP,last:')
    sub("const pose=a.history.findIndex", "const horse=first(a.mountHP,b.mountHP)\n  const pose=a.history.findIndex")
    sub('return {pose,event:first(events(a),events(b)),hp:first(a.hp,b.hp)}','return {pose,horse,event:first(events(a),events(b)),hp:first(a.hp,b.hp)}')
    sub("version:variants[key].fit?","version:variants[key].field?'trial/6':variants[key].fit?")
    sub('const due=b.arrows.filter(a=>a.end===b.tick+1)','const flying=b.arrows.slice()')
    tail('    step(b)','    const due=flying.filter(a=>!b.arrows.includes(a))')
    sub('tails.set(b.tick,due)',"tails.set(b.tick,due.map(a=>a.flight?{...a,stop:b.notes.find(n=>n.field&&n.mode==='shoot'&&n.id===a.id&&n.start===a.flight.draw&&n.hit)?.hit.t}:a))")
    sub('target,damage] of b.events.slice(n)','target,damage,,,horse] of b.events.slice(n)')
    sub('log.push({tick,kind,id,target,damage})','log.push({tick,kind,id,target,damage,horse})')
    sub('hp:r.hp.at(-1),last:r.last','hp:r.hp.at(-1),mounts:r.report.mounts?.map(m=>m.hp),last:r.last')
  }
  if(f==='combat-lab/infantry/fixtures.js')tail('if(state?.vz)state.vz*=-1','    if(state?.vx)state.vx*=-1')
  if(f==='combat-lab/trial/server.mjs'){
    sub('??5194','??5196')
    tail("  put('combat-lab/fit/fit.css')","  for(const f of ['options','actions','tracks','air','space','close','layouts','readout'])put('combat-lab/flight/'+f+'.js')")
    sub('source:meta.base.build,','source:meta.base.build,bake:meta.bake,')
  }
  return page(f,s,edit)
}
for(const [f,h] of Object.entries(m.files)){
  const bytes=readFileSync(join(root,base,f))
  assert.equal(sha(bytes),h,f)
  const mod=f==='sim.js'||f==='art.js'||f.startsWith('combat-lab/trial/')||f==='combat-lab/infantry/fixtures.js'||f==='combat-lab/timeline.js'
  put(f,mod?inject(f,bytes.toString()):bytes)
}
for(const name of readdirSync(import.meta.dirname).sort())if(/^[\w-]+\.m?js$/.test(name))
  put('combat-lab/flight/'+name,readFileSync(join(import.meta.dirname,name)))
const tracks=Object.fromEntries(Object.entries(source.rows).filter(([k])=>/^(great|point|sabre|riderBlade|charge|doubleWait|compact2|high)/.test(k))
  .map(([key,r])=>[key,r.points.slice(0,13).map(p=>[p.grip,p.tip])]))
put('combat-lab/flight/tracks.js','export const tracks='+JSON.stringify(tracks)+'\n')
put('fifth.json',JSON.stringify(Object.fromEntries(Object.entries(R5.cases).map(([k,c])=>[k,
  {input:c.input,hash:c.branches.F.hash,notes:hash(c.branches.F.notes)}]))))
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim()
const meta={...m,format:'field-trial/6',build:hash(files),previous:prior,bake:sha(bake),files,
  head:git('rev-parse','HEAD'),status:git('status','--short','--branch')}
writeFileSync(join(dir,'trial.json'),JSON.stringify(meta,null,2),{flag:'wx'})
console.log(dir)
