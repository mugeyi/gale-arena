// Read-only identity and evidence check. No simulator, server, or package build is started.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { engine, read, sha } from './evidence.mjs'
import { sources } from '../source-inputs.js'
const index = read('combat-acceptance/evidence.json')
assert.equal(engine(), index.engine, 'CLI or simulation changed')
const records = Object.fromEntries(Object.entries(index.results).map(([key,dir])=>[key, read(dir+'/results.json')]))
const { baseline, playback, compat, fallback } = records
for(const [key,r] of Object.entries(records)){
  assert.equal(r.node,index.node)
  assert.equal(r.engine,key==='fallback'?compat.reverted:index.engine)
  if(!r.shots || !r.browser)continue
  assert.deepEqual(r.errors,[])
  if(key!=='fallback') assert.deepEqual(r.sources,sources(['main.js','wheel.js','cup-worker.js','server.js']))
  for(const [shot,digest] of Object.entries(r.shots)){
    assert.equal(sha(readFileSync(index.results[key]+'/'+shot+'.png')),digest,shot)
  }
}
assert.equal(baseline.parent,index.K)
assert.equal(baseline.rows.length,140)
assert.deepEqual([baseline.receiver.hit.zone,baseline.receiver.hit.bar,baseline.receiver.hit.code],['rider',0,'bind'])
assert.deepEqual(compat.histories.map(r=>r.version),[2,3,4,5,6,7,8,9,10])
assert.equal(compat.old,index.old)
assert(compat.rollback && compat.privateStateHidden)
assert.equal(fallback.legacyEnd,compat.oldEnd)
assert.deepEqual(fallback.checks.map(c=>c.version??c.format),[1,2,2,1,'gale-cup/4'])
for(const [key,result,expected] of [['cup',records.cup,compat.cup],['fallback',fallback,compat.legacyCup]]){
  const cup=read(index.results[key]+'/cup.json')
  const row=result.checks.at(-1)
  assert.equal(sha(JSON.stringify(cup)),row.digest)
  // UI puts slopes before seeds. Re-serialize only the spec in the CLI fixture's field order.
  cup.spec=Object.fromEntries(Object.keys(read('cup-v2.json')).map(field=>[field,cup.spec[field]]))
  assert.equal(sha(JSON.stringify(cup)),expected)
  assert.equal(row.expected,expected)
}
assert.equal(records.main.checks.length,12)
assert.equal(records.duo.checks.length,3)
assert.equal(playback.samples.length,17)
assert.equal(playback.reports[playback.final.tick],compat.newEnd)
for(const [file,digest] of Object.entries(index.files))
  assert.equal(sha(readFileSync(file)),digest,file)
for(const [file,row] of Object.entries(read(index.logs+'/changes.json')))
  assert.equal(sha(readFileSync(file)),row.after,file)
for(const job of index.commands) assert.equal(job.exit,0)
console.log('Verified',index.engine,baseline.rows.length,'K references,',Object.keys(index.files).length,'files')
