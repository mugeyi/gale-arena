import {once} from 'node:events'
import {pathToFileURL} from 'node:url'
import {resolve,join} from 'node:path'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

// Give the visual fix its own asset fingerprint. Preserve the simulation
// package and the checksums of all prior comparisons and replay exports.
export async function viewer(root){
  const load=f=>import(pathToFileURL(join(root,f)))
  const {meta,hash,sha}=await load('combat-lab/trial/identity.mjs')
  assert.equal(meta.format,'field-trial/8')
  const {assets}=await load('combat-lab/trial/server.mjs')
  const {serve}=await load('combat-lab/serve.mjs')
  const app=assets(),path='combat-lab/trial/view.js'
  const original=app.store.get('/'+path).toString()
  const old='t+(ms-last)*.02',safe='t+Math.max(0,ms-last)*.02'
  assert.equal(original.split(old).length,2)
  // A queued frame can predate the play button's performance.now().
  const corrected=Buffer.from(original.replace(old,safe))
  app.store.set('/'+path,corrected)
  app.manifest.files[path]=sha(corrected)
  app.manifest.viewer=sha(readFileSync(import.meta.filename))
  app.manifest.build=hash(app.manifest.files)
  app.store.set('/manifest.json',Buffer.from(JSON.stringify(app.manifest)))
  return {app,serve}
}
if(import.meta.main){
  const {app,serve}=await viewer(resolve(process.argv[2]))
  const server=serve(Number(process.argv[3]??5200),app)
  await once(server,'listening')
  console.log('http://127.0.0.1:'+server.address().port+'/',app.manifest.build)
}
