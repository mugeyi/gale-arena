import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { cpus, release } from 'node:os'
import { createHash } from 'node:crypto'
import { sources } from '../source-inputs.js'
import assert from 'node:assert/strict'

export const sha = x => createHash('sha256').update(x).digest('hex')
export const hash = x => sha(JSON.stringify(x))
export const read = f => JSON.parse(readFileSync(f))
export const engine = () => hash(sources(['cup.js', 'league.js', 'sim.js']))
export function evidence(test, extra={}) {
  const folder = join('.experiments', 'formal-v2-' + test + '-' + Date.now())
  mkdirSync(folder)
  const base = {test, engine:engine(), node:process.version, cpu:cpus()[0].model, os:release(), ...extra}
  console.log(folder)
  return (name, obj) => {
    const bytes = Buffer.isBuffer(obj) ? obj : JSON.stringify({...base, ...obj}, null, 2)+'\n'
    writeFileSync(join(folder,name),bytes,{flag:'wx'})
    return sha(bytes)
  }
}
export function reference(folder, key, calibration=false) {
  const index = read('combat-lab/'+folder+'/evidence.json')
  const file = index[calibration?'calibration':'files'][key]
  const bytes=readFileSync(join('.experiments',file.path))
  assert.equal(sha(bytes),file.sha)
  const data=JSON.parse(bytes)
  assert.equal(data.build,calibration?file.build:index.build)
  return data
}
