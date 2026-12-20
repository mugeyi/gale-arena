import {readFileSync,readdirSync,writeFileSync,mkdirSync} from 'node:fs'
import {join,resolve,dirname} from 'node:path'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {page} from './page.mjs'
import {adaptChecks} from './checks.mjs'

const root=fileURLToPath(new URL('../../',import.meta.url))
const old=resolve(process.argv[2]??join(root,'.work','combat-trial-1797672417519'))
const sha=x=>createHash('sha256').update(x).digest('hex')
const hash=x=>sha(JSON.stringify(x))
const prior=JSON.parse(readFileSync(join(old,'trial.json')))
assert.equal(prior.build,'f6f8a84fda4f80d92e089bc824b4617e23e5a0db39597758fde9f5045b1f4fb5')
assert.equal(hash(prior.files),prior.build)
assert.equal(hash(prior.base.files),'8ab7bfdaa03f12aa63ff6de102605d2aafeed6a60548222f519cb33e16d55ecb')
assert.equal(hash(prior.base.engineFiles),prior.base.engine)
assert.equal(prior.node,process.version)
const output=join(root,'.work','combat-fit-'+Date.now())
mkdirSync(output)
const files={}
function put(f,bytes){
  assert(/^(?:[\w-]+\/)*[\w.-]+\.(?:js|mjs|html|css|glb|md|json)$/.test(f))
  const p=join(output,f)
  mkdirSync(dirname(p),{recursive:true})
  writeFileSync(p,bytes,{flag:'wx'})
  assert.equal(sha(readFileSync(p)),sha(bytes))
  files[f]=sha(bytes)
}
function edit(s,from,to){
  assert.equal(s.split(from).length,2,from)
  return s.replace(from,()=>to)
}
// Binding to the previous round is explicit. All changes below exist in
// this newly generated copy only. sim.js and the rig retain the R4 bytes.
function adapt(name,s){
  if(name==='check.mjs')return adaptChecks(s,edit)
  if(name==='rig.mjs'){
    const observer=edit(edit(s,"'./identity.mjs'","'../trial/identity.mjs'"),
      'return {path,edge,shield,clip:',"return {offhand:p.left?v(p.left):null,shoulder:p.root?v(pt(p.root.getObjectByName('UpperL').matrixWorld)):null,path,edge,shield,clip:")
    put('combat-lab/fit/observer.mjs',observer)
  }
  if(name==='identity.mjs'){
    s=edit(s,'infantry-trial/4','infantry-trial/5')
    return edit(s,"'trial-'+label","'fit-'+label")
  }
  if(name==='run.js')return edit(s,"version:'trial/4'","version:variants[key].fit?'trial/5':'trial/4'")
  if(name==='rules.js'){
    s="import {more,titles} from '../fit/options.js'\nimport {plan,resolveContact,bind,plates,measure} from '../fit/actions.js'\n"+s
    s=edit(s,'  for(const id of verdicts.keys()){','  plates(b,live)\n  measure(b,live)\n  for(const id of verdicts.keys()){')
    s=edit(s,'const gap=',"Object.assign(variants,more(variants.V))\nObject.assign(labels,titles)\nconst gap=")
    s=edit(s,"  message(b,u,'start',{distance:quant(d),predicted:quant(predicted),ready:u.ready})",[
      '  const details=opt.fit?plan(b,u,v,live,d):null',
      "  message(b,u,'start',{distance:quant(d),predicted:quant(predicted),ready:u.ready,...details})"
    ].join('\n'))
    s=edit(s,'hit=scan(b,u,live)','hit=s.fit?resolveContact(b,u,live):scan(b,u,live)')
    s=edit(s,'const factor=weight(s,hit)','const factor=hit.cap==null?weight(s,hit):Math.min(hit.cap,weight(s,hit))')
    return edit(s,'export function after(b,live,verdicts){','export function after(b,live,verdicts){\n  if(b.trial.fit)bind(b)')
  }
  if(name==='sweep.js')return edit(s,'function edgeTest(','export function edgeTest(')
  if(name==='cases.js')return s+"\nimport {extend} from '../fit/layouts.js'\nextend(trials)\n"
  return page(name,s,edit)
}
for(const [f,h] of Object.entries(prior.files)){
  const bytes=readFileSync(join(old,f))
  assert.equal(sha(bytes),h,f)
  put(f,f.startsWith('combat-lab/trial/')?adapt(f.slice('combat-lab/trial/'.length),bytes.toString()):bytes)
}
for(const f of readdirSync(new URL('.',import.meta.url)).sort()){
  if(/^[\w-]+\.(?:m?js|css|html)$/.test(f))put('combat-lab/fit/'+f,readFileSync(new URL(f,import.meta.url)))
}
assert.equal(files['sim.js'],prior.files['sim.js'])
const table=JSON.parse(readFileSync(join(old,'full-tracks.json')))
assert.equal(hash(table),prior.trajectory)
const bevels={}
for(const clip of [1,3,4,5])bevels[clip]=Array.from({length:25},(_,i)=>{
  const samples=table.clips[clip].samples
  const {path,edge}=samples[i*8]
  // Maximum chord deviation at the seven omitted samples for each end.
  // Interior material points use the convex interpolation of both bounds.
  const deviation=index=>{
    if(i===24)return 0
    const start=path[index],end=samples[i*8+8].path[index]
    let peak=0
    for(let j=1;j<8;j++){
      const point=samples[i*8+j].path[index]
      peak=Math.max(peak,Math.hypot(...point.map((v,k)=>v-(start[k]+(end[k]-start[k])*j/8))))
    }
    return Math.ceil(peak*1e6)/1e6
  }
  return {base:path[0],mid:path[1],tip:path[2],edge,error:[deviation(0),deviation(2)]}
})
put('combat-lab/fit/bevels.js','export const bevels='+JSON.stringify(bevels)+'\n')
const former=readFileSync(resolve(process.argv[3]??join(root,'.experiments','trial-checks-1797672422907','cases.json')))
assert.equal(sha(former),'cc984125f1e3a829a4be0e71600954050540f911d360ed46fe5a4610a6fc690a')
const audit=JSON.parse(former)
assert.equal(audit.meta.build,prior.build)
put('former.json',JSON.stringify(Object.fromEntries(Object.entries(audit.cases).map(([k,c])=>
  [k,{input:c.input,hash:c.branches.V.hash,notes:hash(c.branches.V.notes)}]))))
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim()
const meta={...prior,format:'infantry-trial/5',previous:prior.build,files,build:hash(files),
  head:git('rev-parse','HEAD'),status:git('status','--branch','--short')}
writeFileSync(join(output,'trial.json'),JSON.stringify(meta,null,2),{flag:'wx'})
console.log(output)
