import {hash,read} from '../trial/identity.mjs'
import assert from 'node:assert/strict'
import {pike,spacing,tip,rear} from './shape.js'
import {sub,len} from '../infantry/geometry.js'
const old=JSON.parse(read('former.json'))
let previous=0,checks=0,noFull=0,measure=0,stopped=0,rearBlocks=0
export function control(r,key,variant){
  if(variant==='V'&&old[key]){
    assert.deepEqual(r.input,old[key].input)
    assert.equal(hash(r.report),old[key].hash,key+' R4 report')
    assert.equal(hash(r.notes),old[key].notes,key+' R4 contacts')
    previous++
  }
  if(variant!=='F')return
  const seen=new Set()
  for(const n of r.notes){
    const s=n.id+'-'+n.start
    if(n.code==='measure'){
      assert(!seen.has(s))
      assert.equal(n.tick,n.end-7)
      assert(n.prior<=.55&&n.grip>.55)
      seen.add(s)
      measure++
    }
    if(n.grip!=null){
      assert(n.grip>=0&&n.grip+spacing<=1.842)
      for(let i=0;i<=12;i++){
        const {hand,fore,path}=pike({...n,fit:{tail:true}},-3+i/4)
        const mm=(a,b)=>1000*len(sub(a,b))
        assert(Math.abs(mm(hand,fore)-424)<1e-5)
        assert(Math.abs(mm(hand,path[2])-1000*(tip-n.grip))<1e-5)
        assert(Math.abs(mm(path[0],path[2])-1000*(tip+rear))<1e-5)
        checks++
      }
    }
    if(n.hit?.edge&&!n.hit.edge.trustworthy&&n.factor!=null){
      assert(n.factor<=.75)
      noFull++
    }
    if(n.code==='bind'){
      assert(!r.log.some(e=>e.tick===n.tick&&e.id===n.id&&e.damage))
      stopped++
    }
    if(n.hit?.behindHand&&['ally','screen'].includes(n.code))rearBlocks++
  }
}
export function verify(cases){
  assert.equal(previous,100)
  assert(checks>0&&measure>0&&stopped>0&&noFull>0&&rearBlocks>0)
  const results=[]
  const branch=(k,v='F')=>cases[k].branches[v]
  const hit=(key,v='F',id=0)=>branch(key,v).notes.find(n=>n.hit&&n.id===id)
  const amount=(k,v)=>branch(k,v).events.find(e=>e[4])?.[4]??0
  const test=(label,a,b)=>{assert.deepEqual(a,b,label);results.push([label,a])}
  test('short to long',['short','middle','retire'].map(k=>amount(k)),[6,22,0])
  test('tail retained',[hit('tail').code,hit('tail').hit.behindHand,amount('tail'),amount('tail','noTail')],['ally',true,0,6])
  test('open slot',[amount('sideRoom'),amount('offset'),amount('offset','withoutSpace')],[6,6,0])
  test('shield-only catch',[amount('shieldTip','V'),hit('shieldTip').code,amount('shieldTip')],[11,'bind',0])
  test('stance',['front','side','back','trading'].map(k=>hit(k).code),['shield','body','body','body'])
  test('rear screen',[hit('through').code,hit('fence').code,hit('sole').code],['screen','screen','body'])
  test('pike channel',['shaft','clear','opening'].map(k=>hit(k,'F',1).code),['ally','shield','shield'])
  test('crowded press',[hit('twoSides','withoutSpace').code,hit('twoSides').mode,hit('twoSides').code],['ally','compact','body'])
  test('no retarget',branch('lost').notes.some(n=>n.code==='lost'),true)
  test('late move',branch('late').notes.some(n=>n.code==='cancel'),true)
  test('cross',hit('crossPike').code,'miss')
  for(const k of ['fatal','tie'])test(k,branch(k).events.filter(e=>e[1]==='death').length,2)
  test('closing charge',branch('lineFight').events.slice(0,5).map(e=>[e[0],e[1],e[4]]),
    [17,17,17,17,18].map(t=>[t,'brace-block',7]))
  test('one measure',branch('ranks').notes.filter(n=>n.code==='measure'&&n.tick===4).length,5)
  return [...results,['previous',previous],['geometry',checks],['capped',noFull],['measure',measure],
    ['bind',stopped],['rearBlocks',rearBlocks]]
}
