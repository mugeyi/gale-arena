import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {snapshot} from '../serve.mjs'
import {meta,hash,sha} from '../../.work/combat-final-1797681934208/combat-lab/trial/identity.mjs'
const src='.work/motion-review-6f1bf2a-r2'
const ref=JSON.parse(read(join(src,'source.json')))
const {manifest:base}=snapshot()
assert.equal(ref.build,'96b330524204530ee091dba2611a6202439699071b4366f8069a1577db1d6346')
assert.equal(ref.build,hash(ref.hashes))
assert.equal(meta.build,'1a37d0d3a5db32bbdd2183bac113fe86964c6f62f6f8a8f1c4b69933b8743a1d')
assert.equal(ref.game,base.build)
assert.deepEqual(ref.gameFiles,base.files)
assert.equal(base.engine,meta.base.engine)
const delta=Object.keys(ref.hashes).filter(f=>ref.hashes[f]!==meta.files[f])
for(const f of delta)assert(f in base.files&&!base.engineFiles[f],f)
const dir=resolve('.work','combat-joint-rig-'+Date.now()),files={}
mkdirSync(dir)
for(const [f,digest] of Object.entries(ref.hashes)){
  let buf=read(join(src,'lab',f))
  assert.equal(sha(buf),digest,f)
  if(f==='combat-lab/actors.js'){
    const line="else if (u.k===0) spec="
    assert.equal(buf.toString().split(line).length,2)
    buf=buf.toString().replace(line,"else if (u.k===5) spec=[['gear51'],'直剑',.933,.152]\n    "+line)
  }
  mkdirSync(join(dir,f,'..'),{recursive:true})
  write(join(dir,f),buf,{flag:'wx'})
  files[f]=sha(buf)
}
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
const record={...meta,previous:meta.build,review:ref.build,base,delta,files,build:hash(files),
  head:git('rev-parse','HEAD'),status:git('status','--short','--branch'),freeze:sha(read(import.meta.filename))}
write(join(dir,'trial.json'),JSON.stringify(record,null,2),{flag:'wx'})
console.log(dir)
console.log(record.build,base.build,delta)
