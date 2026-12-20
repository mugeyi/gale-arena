import {pathToFileURL} from 'node:url'
import {resolve,join} from 'node:path'
import {readFileSync,readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
export const root=resolve(process.argv[2])
export const load=path=>import(pathToFileURL(join(root,path)))
export const {meta,read,out,hash,sha}=await load('combat-lab/trial/identity.mjs')
assert.equal(meta.format,'field-trial/8')
export const runner=Object.fromEntries(readdirSync(import.meta.dirname).filter(f=>f.endsWith('.mjs')).sort().map(f=>[f,sha(readFileSync(join(import.meta.dirname,f)))]))
export const {run,setup,record,difference}=await load('combat-lab/trial/run.js')
export const {trials,mirror}=await load('combat-lab/trial/cases.js')
export const {score}=await load('combat-lab/balance/stats.js')
