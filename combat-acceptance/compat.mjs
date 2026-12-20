import {readFileSync, writeFileSync, mkdtempSync, mkdirSync} from 'node:fs'
import {join,dirname,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import * as game from '../sim.js'
import * as files from '../replay.js'
import * as arena from '../arena.js'
import {plans} from '../orders.js'
import {sources} from '../source-inputs.js'
import {evidence,read,hash,engine,sha} from './evidence.mjs'
const save=evidence('compat')
async function implementation(dir){
  const get=f=>import(pathToFileURL(resolve(dir,f)))
  return {sim:await get('sim.js'),files:await get('replay.js'),arena:await get('arena.js')}
}
const original=process.argv[2]
const prior=await implementation(original)
const roots=['cup.js','league.js','sim.js']
const old=hash(sources(roots,pathToFileURL(resolve(original)+'/')))
assert.equal(old,'b0b01af5ae19150135aa1357b0426f0265cf6df82d5fc9480445e1145ececfa6')
const clone=mkdtempSync('.work/formal-v2-fallback-')
for(const f of [...Object.keys(sources(roots)),'package.json']){
  const target=join(clone,f)
  mkdirSync(dirname(target),{recursive:true})
  let data=readFileSync(f)
  if(f==='combat-v2/version.js'){
    assert(data.toString().includes('newCombatVersion = 2'))
    data=data.toString().replace('newCombatVersion = 2','newCombatVersion = 1')
  }
  writeFileSync(target,data,{flag:'wx'})
}
const back=await implementation(clone)
const reverted=hash(sources(roots,pathToFileURL(resolve(clone)+'/')))
assert.notEqual(reverted,engine())
const histories=[]
const encode=b=>JSON.parse(JSON.stringify(b))
for(let version=2;version<=10;version++){
  const plan={name:'先前规则',rules:[{group:'*',mode:'attack'}]}
  const counts=[2,2,2,1,1]
  const start=prior.sim.init(99,plan,plan,counts,counts,version===2,version<4,version>=5,version>=6,version===7,
      version<8?0:version===8?7:version===9?31:63)
  while(start.tick<303&&!start.result)prior.sim.step(start)
  const midway=encode(prior.files.archive(start))
  assert.equal(midway.version,version)
  const next=files.restore(midway)
  assert.deepEqual(files.archive(next.b),midway)
  assert(!Object.hasOwn(next.b,'combatVersion'))
  const end=prior.files.archive(prior.sim.finish(start))
  assert.equal(hash(files.archive(game.finish(next.b))),hash(end),'legacy v'+version)
  assert.equal(hash(files.archive(files.restore(end).b)),hash(end))
  histories.push({version,tick:midway.tick,from:hash(midway),to:hash(end)})
}
const legacy=prior.sim.init(17)
while(legacy.tick<475)prior.sim.step(legacy)
const mid=encode(prior.files.archive(legacy))
const v10=save('v10-475.json',Buffer.from(JSON.stringify(mid)))
const noMovement=structuredClone(mid)
delete noMovement.movementVersion
assert.deepEqual(files.archive(files.restore(noMovement).b),noMovement)
const a=game.startBattle(17)
while(a.tick<475)game.step(a)
const partial=encode(files.archive(a))
assert.throws(()=>files.restore({...mid,combatVersion:2}))
assert.throws(()=>files.restore({...partial,version:10}))
assert.throws(()=>files.restore({...partial,combatVersion:1}))
assert.throws(()=>prior.files.restore(partial))
assert.throws(()=>files.archive({...a,trial:{}}))
assert.throws(()=>files.archive({...a,legacyMovement:true}))
const zero=game.startBattle(17)
assert.deepEqual(game.observe(zero.units,0,true,0,zero.mounts),game.observe(game.init(17).units,0,true,0,game.init(17).mounts))
for(const side of [0,1]){
  const visible=game.observe(a.units,side,true,a.tick,a.mounts)
  assert.deepEqual(visible,prior.sim.observe(a.units,side,true,a.tick,a.mounts))
  assert(visible[0].every(u=>Number.isFinite(u.ready)&&Number.isFinite(u.wind)))
  assert(visible[1].every(u=>!('ready' in u)&&!('wind' in u)))
  for(const k of ['notes','trial','stroke','field','parry','watch','combatVersion','fit']){
    assert(!JSON.stringify(visible).includes('"'+k+'":'),k)
  }
}
const oldEnd=prior.files.archive(prior.sim.finish(legacy))
const newEnd=files.archive(game.finish(a))
const fingerprint=(context,b)=>hash(context.files.archive(context.sim.finish(b)))
assert.equal(fingerprint(back,back.sim.startBattle(17)),hash(oldEnd))
assert.equal(fingerprint(back,back.files.restore(partial).b),hash(newEnd))
assert.equal(fingerprint(back,back.files.restore(mid).b),hash(oldEnd))
assert.equal(fingerprint({sim:game,files},files.restore(mid).b),hash(oldEnd))
assert.deepEqual(back.arena.currentCup,{format:prior.arena.format,api:prior.arena.api,rules:prior.arena.rules})
const spec=read('cup-v2.json')
assert.deepEqual({...spec,...arena.currentCup},spec)
const before={...spec,...back.arena.currentCup}
const oldCup=await prior.arena.tournament(before)
const verifyOld=await arena.tournament(oldCup)
assert.deepEqual(verifyOld,oldCup)
assert.equal((await arena.replayMatch(verifyOld,0)).version,10)
const current=await arena.tournament(spec)
assert.deepEqual(await back.arena.tournament(current),current)
assert.deepEqual(await arena.replayMatch(current,0),newEnd)
assert.equal((await arena.replayMatch(current,0,true)).version,11)
for(const change of [{rules:before.rules},{format:before.format},{api:'gale-plan/4'}])
  await assert.rejects(arena.prepare({...spec,...change}))
await assert.rejects(arena.tournament({...current,spec:{...current.spec,...back.arena.currentCup}}))
const extra=[]
for(const counts of [[3,2,2,1,1],[8,7,6,4,4]]){
  const one=game.finish(game.startBattle(43,plans[2],plans[10],counts,undefined,true))
  const two=game.finish(game.startBattle(43,plans[10],plans[2],counts,undefined,true))
  arena.mirror(one,two)
  if(two.arrows.length){
    const damaged=structuredClone(two)
    damaged.arrows[0].flight.end[1]+=.01
    assert.throws(()=>arena.mirror(one,damaged),/在途箭/)
  }
  extra.push({size:one.units.length,state:hash(game.report(one)),tick:one.tick,inFlight:two.arrows.length})
}
assert(extra.some(s=>s.inFlight>0))
console.log(save('results.json',{old,clone,reverted,histories,extra,v10,oldEnd:hash(oldEnd),newEnd:hash(newEnd),
  legacyCup:hash(oldCup),cup:hash(current),rollback:true,privateStateHidden:true}),histories.length)
