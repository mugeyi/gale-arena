// Build an isolated copy of the actual spectator server, with only the new-game switch changed.
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { sources } from '../source-inputs.js'
import { hash } from './evidence.mjs'

export async function fallback() {
  const clone = mkdtempSync('.work/formal-v2-view-')
  const snapshot = pathToFileURL(resolve(clone) + '/')
  const roots = ['cup.js', 'league.js', 'sim.js']
  const web = ['main.js', 'wheel.js', 'cup-worker.js', 'server.js']
  const assets = [
    'index.html', 'package.json', 'style.css', 'cup.css', 'riding.css', 'match-panel.css',
    'human-motion/v4/company.glb', 'human-motion/mixamo/company.glb',
    'human-motion/riders/riders.glb', 'human-motion/arsenal/arsenal.glb',
    'horse-motion/horse.glb', 'horse-motion/field.glb',
    'node_modules/three/build/three.core.js', 'node_modules/three/build/three.module.js',
    ...['controls/OrbitControls', 'loaders/GLTFLoader', 'utils/BufferGeometryUtils', 'utils/SkeletonUtils']
      .map(s=>'node_modules/three/examples/jsm/'+s+'.js'),
  ]
  for (const f of [...Object.keys(sources([...web,...roots])), ...assets]) {
    const target = join(clone,f)
    mkdirSync(dirname(target),{recursive:true})
    let bytes=readFileSync(f)
    if(f==='combat-v2/version.js') bytes=bytes.toString().replace('newCombatVersion = 2','newCombatVersion = 1')
    writeFileSync(target,bytes,{flag:'wx'})
  }
  const current=sources(roots), switched=sources(roots,snapshot)
  assert.deepEqual(Object.keys(current).filter(f=>switched[f]!==current[f]),['combat-v2/version.js'])
  execFileSync(process.execPath,['league.js','17','0','1','rerun.json'],{cwd:clone,windowsHide:true})
  const rerun=JSON.parse(readFileSync(join(clone,'rerun.json')))
  assert.equal(rerun.version,10)
  const { serve } = await import(new URL('server.js',snapshot))
  return {serve,rerun,meta:{clone,sources:sources(web,snapshot),engine:hash(sources(roots,snapshot)),legacyEnd:hash(rerun)}}
}
