import assert from 'node:assert/strict'
export function captureTests(cases){
  const checks=[]
  const branch=(key,k='V')=>cases[key].branches[k]
  const first=(key,k)=>branch(key,k).events.find(e=>e[4])?.slice(0,5)??null
  const action=(key,k,id=0)=>branch(key,k).notes.find(n=>n.id===id&&!['start','lock'].includes(n.code))
  function check(text,a,b){
    assert.deepEqual(a,b,text)
    checks.push([text,a])
  }
  check('front A',first('front','A'),[6,'strike-block',0,2,12])
  check('front T',first('front','T'),[9,'strike-block',0,2,12])
  check('front V',first('front'),[8,'strike-block',0,2,12])
  check('withdraw A / V',[first('within','A')?.[4],first('within')],[20,null])
  check('before impact',action('late').code,'cancel')
  check('after impact',branch('early').events.filter(e=>e[4]).length,1)
  check('ally, slot, clear',['shaft','opening','clear'].map(k=>action(k,'V',1).code),['ally','shield','shield'])
  check('screen',action('through').code,'screen')
  check('lost',action('lost','V',1).code,'lost')
  check('side and back',['side','back'].map(k=>action(k).code),['body','body'])
  check('idle versus raised',[action('front','idle').code,action('front').code],['body','shield'])
  check('mutual exposure',branch('trading').events.slice(0,2).map(e=>e[4]),[20,20])
  check('angle',['leftShield','rightShield'].map(k=>action(k).code),['body','shield'])
  check('press',action('crowd').mode,'press')
  check('compact / open',['both','room'].map(k=>action(k).mode),['compact','cut'])
  check('paid counter',branch('answer').notes.filter(x=>x.id===0&&x.code==='start').map(x=>[x.tick,x.mode]),
    [[12,'counter'],[55,'counter'],[98,'counter']])
  for(const key of ['fatal','tie'])
    check(key+' double death',branch(key).events.filter(e=>e[1]==='death').map(e=>e[0]),key==='fatal'?[8,8]:[10,10])
  for(const key of ['slide','crossPike'])
    check(key+' direction',[action(key,'turn').code,action(key).code],['body','miss'])
  check('short and long',['short','middle'].map(k=>first(k)[4]),[6,22])
  check('front shaft and short',['long','V'].map(k=>action('closePike',k).code),['shaft','shield'])
  check('past point',['long','V'].map(k=>action('short',k).code),['side','body'])
  check('withdraw cost',['long','V'].map(k=>action('retire',k).code),['body','miss'])
  check('grip boundary',['tip','threshold'].map(k=>action(k).mode),['short','long'])
  check('rear occupancy',action('backRow','V',1).code,'ally')
  check('distance at start',['V','predict'].map(k=>action('lineFight',k,6).mode),['long','short'])
  return checks
}
