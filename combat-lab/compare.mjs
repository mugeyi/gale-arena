import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import {catalog} from './cases.js'
import {snapshot} from './serve.mjs'

const [a,b]=process.argv.slice(2)
if(!a||!b)throw Error('Usage: node combat-lab/compare.mjs <check-folder> <web-folder>')
const read=folder=>JSON.parse(readFileSync(join(folder,'result.json'),'utf8'))
const core=read(a),web=read(b)
assert.deepEqual(core.manifest,web.manifest,'different dependencies')
assert.deepEqual(core.manifest,snapshot().manifest,'working files differ from the snapshots')
assert.equal(web.pairs.length,6)
assert.deepEqual(web.errors,[])
assert.equal(web.rates.length,4)
for(const name of Object.keys(catalog)){
  assert(web.checks.some(([key,t])=>key===name&&t===catalog[name].t),'missing scenario '+name)
}
for (const item of web.pairs){
  const ref=core.wrists.find(x=>x.key===item.key&&Math.abs(x.left-item.t)<1e-6)
  assert(ref,item.key+' '+item.t)
  assert(Math.abs(item.before-ref.pair[0])<.00001 && Math.abs(item.after-ref.pair[1])<.00001)
  console.log(item.key,item.t,'mm',+(item.before*1000).toFixed(3),+(item.after*1000).toFixed(3))
}
for(const [name,digest] of Object.entries(web.shots)){
  assert.equal(createHash('sha256').update(readFileSync(join(b,name+'.png'))).digest('hex'),digest)
}
console.log('same build',core.manifest.build,'checks',web.checks.length,'captures',Object.keys(web.shots).length)
