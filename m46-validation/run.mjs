// One-shot execution only at the frozen commit. A partial ledger locks the runner.
import assert from 'node:assert/strict'
import { dir, read, save, sha, digest, runtime, git, fs } from './io.mjs'
import { watch, mirrored, compare, diagnostic, metrics, intervals } from './observe.mjs'
import { init, step } from '../sim.js'
import { archive } from '../replay.js'
import { inspectPlan, mirror, parsePlan } from '../arena.js'
const path=dir+'manifest.json', m=read(path), frozen=git('rev-parse','HEAD')
assert.equal(git('branch','--show-current'),m.branch)
assert.equal(git('rev-parse','HEAD^'),m.base)
assert.equal(git('status','--porcelain'),'')
assert.equal(git('log','-1','--format=%H','--',path),frozen)
assert.deepEqual(runtime(),m.runtime)
const plans={}
for(const [name,file] of Object.entries(m.files)){
  const p=parsePlan(fs.readFileSync(file.file))
  plans[name]=p
  assert.deepEqual({...file,...await inspectPlan(p)},file)
}
const inputs={...m.inputs,...Object.fromEntries(Object.values(m.files).map(x=>[x.file,x.sha256])),[path]:digest(path)}
const log=dir+'ledger.ndjson', output=dir+'evidence/'
fs.mkdirSync(output)
const ledger=fs.openSync(log,'wx')
const totals={T:0,H:0}, results=[]
function run(job){
  for(const [p,hash] of Object.entries(inputs))assert.equal(digest(p),hash,p)
  assert(++totals[job.topic]<=m.budget[job.topic]&&totals.T+totals.H<=36)
  assert.equal(m.jobs[totals.T+totals.H-1].id,job.id)
  const input=[plans[job.red],plans[job.blue]]
  fs.writeSync(ledger,JSON.stringify({number:totals.T+totals.H,job,frozen,manifest:inputs[path],utc:new Date()})+'\n')
  fs.fsyncSync(ledger)
  const b=init(job.seed,...input,...job.counts,false,false,true,true,job.slopes)
  const x=watch(b,job,step)
  const file=archive(b)
  assert(file.version===10&&file.movementVersion===1&&file.slopes===false)
  const root=output+job.id, trace=root+'.json.gz'
  // Keep a directly importable original and variant of one anchor per topic.
  const key=!job.side&&['T-O0-801','H-P1-1'].includes(job.block)
  const battle=root+'-v10.json'+(key?'':'.gz')
  save(trace,x);save(battle,file)
  const score=b.result.winner<0?1:b.result.winner===job.side?3:0
  const row={job,battle,trace,hashes:[digest(battle),digest(trace)],mirror:mirrored(x),
    result:b.result,score,diagnostic:diagnostic(x,b.tick),full:metrics(x,b.tick)}
  console.log(totals.T+totals.H,job.id,b.tick,score)
  results.push(row)
  return {x,b,row}
}
for(const [block,jobs] of Map.groupBy(m.jobs,j=>j.block)){
  const pairs=[]
  for(let i of [0,2]){
    const a=run(jobs[i]), b=run(jobs[i+1])
    mirror(a.b,b.b)
    assert.deepEqual(a.row.mirror,b.row.mirror,block+' custom mirror')
    assert.deepEqual(a.row.full,b.row.full)
    assert.deepEqual(a.row.diagnostic,b.row.diagnostic)
    pairs.push([a,b])
  }
  for(let side of [0,1]){
    const [a,b]=pairs.map(p=>p[side])
    const audit=compare(a.x,b.x)
    for(const {row,x} of [a,b]){
      row.common=metrics(x,audit.n)
      row.commonDiagnostic=diagnostic(x,audit.n)
      row.windows=intervals(x,audit.n)
      row.comparison=audit
      row.mirrorPassed=true
    }
    if(side)assert.deepEqual(audit,pairs[0][0].row.comparison)
  }
  save(output+block+'-summary.json',results.slice(-4))
}
fs.closeSync(ledger)
save(dir+'results.json',{frozen,manifest:inputs[path],ledger:digest(log),totals,results})
