// Static only. Run once before committing the preregistration, from repo root.
import { sources } from '../source-inputs.js'
import { plans, roster } from '../orders.js'
import { parsePlan, inspectPlan, api, rules, format } from '../arena.js'
import { hz, limit } from '../sim.js'
import { strict as assert } from 'node:assert'
import { dir, git, sha, digest, runtime, fs, save } from './io.mjs'

const base = git('rev-parse','HEAD')
assert.equal(base,'4c13bd3d2d551f7f144f3444c654e6f260e62840')
assert.equal(git('status','--porcelain','--','.',':(exclude)m46-validation'),'')
const mother = 'm43-round1/plans/P1.json'
const P = {O0:plans[0],O1:plans[1],O11:plans[11],O4:plans[4],P1:parsePlan(fs.readFileSync(mother))}
const T = P.T = structuredClone(P.O11)
T.name = '审势·双确认'
const shield = ['=','it.role',0]
const mean = ['/', ['sum','enemies',['if',shield,'it.vx',0]], ['sum','enemies',shield]]
const m3 = T.program.find(([k])=>k==='m3')
m3[1] = ['and',m3[1],['and',['and',['>','wall.size',0],['=','m7','wall.size']],['<',mean,-0.5]]]
T.program.push(['m7','wall.size'])
const H = P.H = structuredClone(P.O4)
H.name = '纵深·临时接替'
const within = r=>['not',['>',['hypot',['-','it.x','lord.x'],['-','it.z','lord.z']],r]]
H.program.push(
  ['m12',['sum','allies',['and',['and',['=','it.role',1],['<','it.index',5]],within(4)]]],
  ['m13',['sum','enemies',['and',['and',['=','it.role',3],'it.mounted'],within(12)]]],
  ['m14',['if',['and',['not','m14'],['and',['<','time','m2'],['and',['<','danger',12],['not','m3']]]],['+','time',3],'m14']],
  ['m15',['and',['or','m15',['=','m14',['+','time',3]]],
    ['and',['and',['<','time','m14'],['<','time','m2']],['and',['not','m3'],['and',['<','m12',3],['>','m13',0]]]]]]
)
assert.equal(H.rules[7].group,'rider')
H.rules.splice(7,0,{group:'rider',slice:[0,2],mobility:'mounted',mode:'kite',target:'lance',range:12,
  if:['and','m15',['=','me.wind',0]]})
const files = {}
fs.mkdirSync(dir+'plans',{recursive:true})
for(const [key,p] of Object.entries(P)){
  const file=dir+'plans/'+key+'.json'
  if(key==='P1')fs.copyFileSync(mother,file)
  else save(file,p)
  const raw=fs.readFileSync(file), q=parsePlan(raw)
  assert.deepEqual(q,p)
  files[key]={file,bytes:raw.length,sha256:sha(raw),...await inspectPlan(q)}
  console.log(key,files[key].cost,files[key].bytes)
}
const map={}
for(const [a,b] of [['O11','T'],['O4','H']]){
  map[b]=P[a].rules.map((r,i)=>{
    const j=b==='H'&&i>=7?i+1:i
    assert.deepEqual(P[b].rules[j],r)
    return j
  })
}
assert.equal(JSON.stringify(H.rules).match(/"prev"/g).length,1)
assert(JSON.stringify(H.rules[4]).includes('["=","prev",4]'))
const jobs=[]
for(const [topic,opps,seeds,old] of [['T',['O0','O1'],[801,901],'O11'],['H',['O1','P1'],[1,2],'O4']])
  for(const opponent of opps)for(const seed of seeds)
    for(const plan of [old,topic])for(const side of [0,1]){
      const block=[topic,opponent,seed].join('-')
      jobs.push({id:block+'-'+plan+'-'+side,topic,block,seed,opponent,plan,side,
        red:side?opponent:plan,blue:side?plan:opponent,counts:[roster,roster],slopes:false})
    }
const engine=sources(['arena.js','sim.js','replay.js'])
const inputs={...engine,...Object.fromEntries(['source-inputs.js',mother,'package.json','M46-DESIGN.md',
  ...['protocol.md','io.mjs','freeze.mjs','observe.mjs','run.mjs','verify.mjs'].map(x=>dir+x)].map(f=>[f,digest(f)]))}
save(dir+'manifest.json',{base,branch:git('branch','--show-current'),statusOutsideStudy:'clean',runtime:runtime(),
  inputs,engine:sha(JSON.stringify(engine)),version:'24.0.0',api,rules,format,hz,limit,movementVersion:1,
  files,oldToNew:map,added:{H:7},budget:{T:16,H:16,extraPerTopic:2,total:36},jobs})
