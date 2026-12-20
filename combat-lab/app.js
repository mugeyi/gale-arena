import {groups,catalog,setup,names} from './cases.js'
import {build,inspect} from './timeline.js'
import {field} from './stage.js'
import {separation} from './measure.js'
import {hz,clamp,report,stats} from '../sim.js'
import {capHP} from '../mounts.js'

const $=id=>document.getElementById(id)
const all=s=>[...document.querySelectorAll(s)]
const manifest=await (await fetch('/manifest.json')).json()
const preset=()=>[17,0,0,0]
const frameQ=384
const anchors={
  sabre:[['新 28',46.315104],['旧骑剑',84.265625],['新 27',122.1875]],
  riderBlade:[['新 27',33+68/384],['新 28',72.315104],['旧骑剑',111.265625]],
  bow:[['离弦',15],['尾帧',20.75],['到期',21]],
  compact2:[['受制',74],['刹车',76],['三枪',83]],
  trot:[['起手',39],['持枪',41],['结算',45]],
}
const flags=()=>Object.fromEntries(all('#layers input').map(x=>[x.name,x.checked]))
const selection=(group,data,value)=>{
  for(const el of all('#'+group+' [data-'+data+']')){
    const on=el.dataset[data]===String(value)
    el.classList.toggle('on',on)
    el.setAttribute('aria-pressed',String(on))
  }
}
function btn(label,fn){
  const b=document.createElement('button')
  b.textContent=label
  b.onclick=fn
  return b
}
let dirty=true, playing=false,rate=.25,prevTime=null
let entry,run,id,target,inputParams,t,calibrated=true,pinned=null,marked=null
let measure,last,detail,logButtons=[],oldStep=-1
const invalidate=()=>{dirty=true}
const fieldView=field($('stage'),$('overlay'),invalidate)
const scale=n=>+n.toFixed(6)
const clock=tick=>'T '+String(scale(tick))
const unitName=u=>(u.team?'苍 ':'赤 ')+u.id+' · '+names[u.k]
const disabled=()=>!!document.querySelector('dialog[open]')
const lineName=u=>u.layers[0]?.name.replace('/upper','')??'无骨骼动作'
const eventName=e=>e.label+(e.damage?' −'+e.damage:'')
function stop(){
  playing=false;prevTime=null
  $('play').textContent='▶ 播放'
  invalidate()
}
function jump(value,event=null){
  stop()
  t=clamp(Math.round(value*frameQ)/frameQ,0,run.last)
  pinned=event
  invalidate()
}
function play(){
  if(playing)return stop()
  if(t>=run.last)t=0
  playing=true
  pinned=null
  prevTime=null
  $('play').textContent='Ⅱ 暂停'
}
function camera(name){
  fieldView.lens(name)
  invalidate()
}
function selectUnit(a,b){
  id=a;target=b
  const list=run.tape.seek(0).units.filter(u=>u.k!==5)
  for(const [key,x] of [['actor',id],['target',target]]){
    const el=$(key)
    el.replaceChildren(...list
      .filter(u=>u.team===list.find(v=>v.id===x).team).map(u=>new Option(unitName(u),u.id)))
    el.value=x
    el.parentElement.style.setProperty('--team',list.find(v=>v.id===x).team?'var(--blue)':'var(--red)')
  }
  oldStep=-1;measure=null
  historyList()
}
function choose(key,params=preset()){
  const next=build(setup(key,...params))
  stop()
  inputParams=params
  entry=catalog[key]
  run=next
  fieldView.load(run)
  $('case').value=key
  $('title').textContent=entry.name
  $('chapter').textContent='长风隘　/　'+Object.keys(groups).find(g=>groups[g][key])
  $('meta').textContent='种子 '+params[0]+'　·　'+run.input.red.length+' 对 '+run.input.blue.length+'　·　'+
    (params.slice(1).some(Boolean)?'已调部署':'预设站位')+'　·　'+run.last+' 步'
  $('seek').max=run.last*frameQ
  $('anchors').replaceChildren(...(anchors[key]??[]).map(([label,at])=>btn(label,()=>jump(at))))
  $('anchors').hidden=params.slice(1).some(Boolean)
  selectUnit(entry.id,entry.target)
  jump(entry.t)
  camera(entry.lens)
  history.replaceState(null,'','#'+key)
}
function historyList(){
  const log=run.log.filter(e=>!$('related').checked || [e.id,e.target].some(x=>x===id || x===target))
  marked=null;pinned=null
  $('count').textContent=log.length
  logButtons=log.map(e=>{
    const b=btn('',()=>jump(e.tick,e))
    const pair=e.id+(e.target==null?'':' → '+e.target)
    b.innerHTML='<b>'+e.tick+'</b><i>'+pair+'</i><span>'+e.label+'</span><strong>'+
      (e.damage?(e.horse?'马 ':'人 ')+'−'+e.damage:'')+'</strong>'
    b.title=clock(e.tick)+' '+pair+' '+eventName(e)
    return {e,b}
  })
  $('events').replaceChildren(...logButtons.map(x=>x.b))
  if(!log.length)$('events').textContent='此战例没有相关事件'
  $('markers').replaceChildren(...[...new Map(log.map(x=>[x.tick,x])).values()].map(e=>{
    const b=btn('',()=>jump(e.tick,e))
    b.title=clock(e.tick)+' '+eventName(e)
    b.setAttribute('aria-label',b.title)
    b.style.left=(e.tick*100/run.last)+'%'
    return b
  }))
  invalidate()
}
function showEvents(){
  const row=logButtons.find(x=>x.e===pinned) ??
    logButtons.find(x=>x.e.tick===Math.floor(t)&&x.e.id===id&&x.e.target===target) ??
    logButtons.find(x=>x.e.tick===Math.floor(t)) ??
    logButtons.findLast(x=>x.e.tick<=t)
  if(marked!==row){
    marked?.b.classList.remove('active')
    marked=row
    if(row){
      row.b.classList.add('active')
      const box=$('events')
      const y=row.b.getBoundingClientRect().top-box.getBoundingClientRect().top
      if(y<0 || y+row.b.offsetHeight>box.clientHeight)box.scrollTop+=y-box.clientHeight/2
    }
  }
  const e=row?.e
  $('reason').textContent=!e?'尚无事件。可点记录或金色刻度跳到相应时刻。':
    clock(e.tick)+' · '+e.label+'　'+(e.details||e.kind)+
    (e.loss!=null?'。当步'+(e.horse?'马':'人')+'实损 '+e.loss:'')
}
function hp(key,b,u){
  const life=capHP(u,stats)
  const horse=b.mounts[u.mount]
  $(key).innerHTML='<i style="--hp:'+100*u.hp/life+'%"></i><b>'+u.hp+'</b> / '+life+
    (horse?'　马 '+horse.hp:'')
}
function readings(){
  const tick=Math.floor(t)
  if(oldStep===tick)return
  oldStep=tick
  const b=run.tape.seek(tick)
  detail=inspect(b,id,target)
  const d=detail,u=b.units[id],v=b.units[target]
  hp('hpA',b,u);hp('hpB',b,v)
  $('step').textContent='逻辑步 '+tick
  const list=[['中心距',d.d.toFixed(2),'m'],['实速',d.speed.toFixed(2),'m/s'],['朝向偏差',Math.abs(d.angle*180/Math.PI).toFixed(1),'°'],
    ['阶段',d.phase],['起手剩余',d.wind,'步'],['冷却剩余',d.remaining,'步']]
  if(u.k===3)list.push(['压枪',d.level??0,'/11'],['助跑',d.run.toFixed(2),'m'],['冲锋',d.charge?'是':'否'])
  else list.push(['装备射程',d.range.toFixed(2),'m'],['目标编号',d.aim??'—'],['对方成阵',v.braced?'是':'否'])
  $('readings').innerHTML=list.map(([label,value,unit])=>'<span>'+label+'<b>'+value+' <em>'+(unit??'')+'</em></b></span>').join('')
}
function paint(){
  dirty=false
  const f=flags()
  last=fieldView.draw(t,id,target,calibrated,f)
  const {one,two,frame,b,mode}=last
  selection('lens','lens',mode)
  selection('mode','mode',calibrated?'cal':'raw')
  $('time').textContent=clock(t)
  $('seconds').textContent=(t/hz).toFixed(3)+' s / '+(run.last/hz).toFixed(2)+' s'
  $('seek').value=Math.round(t*frameQ)
  $('stamp').textContent=(fieldView.controls.enabled?'':'机位已锁　')+'1 m / 格'
  const arrow=frame.arrows.filter(a=>a.start<=t && t<a.end)
  const tail=frame.arrows.length-b.arrows.length
  const upper=one.layers[0]
  $('action').textContent=(one.weapon?.kind??'过渡姿态')+'　'+(one.root?lineName(one):'备用动作')+(one.corrected?'　·　右腕校准':'')
  $('timing').textContent=(upper?'相位 '+(upper.phase*100).toFixed(1)+'%　权重 '+(upper.weight*100).toFixed(1)+'%':'')+
    '　飞箭 '+arrow.length+(tail?'　尾帧 +'+tail:'')
  if(!playing && (!measure || measure.t!==t || measure.calibrated!==calibrated || measure.mode!==mode)){
    const delta=one.weapon?.kind==='骑剑'?fieldView.compareTips(t,id):null
    measure={t,calibrated,mode,gap:separation(one,two),delta}
  }
  $('delta').hidden=playing||!measure?.delta
  if(!$('delta').hidden){
    const mm=measure.delta.map(n=>(n*1000).toFixed(1))
    $('delta').innerHTML='后 1/384 步剑尖位移　<b>原始 '+mm[0]+' mm</b>　<b>校准 '+mm[1]+' mm</b>'
  }
  const gap=playing?null:measure?.gap
  const hasArrow=run.tails.get(b.tick)?.some(a=>a.id===id) && t<b.tick
  $('note').textContent=hasArrow?(calibrated?'到期前保留飞箭，仅用于插值显示':'原始画面在到期前缺少飞箭'):
    gap==null?'同一判定 · 画面校准不改变伤害':
    gap>.0001?'武器与对方'+(two.shield?'人体及盾牌':'人体')+'间距 ≥ '+(Math.floor(gap*1000)/10).toFixed(1)+' cm':'投影未分开，无法据此认定接触'
  readings()
  $('reason').hidden=!f.events
  showEvents()
  $('load').hidden=true
}
function animate(now){
  if(playing){
    const dt=prevTime==null?0:Math.min(250,now-prevTime)
    prevTime=now
    t=Math.min(run.last,t+dt*hz*rate/1000)
    if(t>=run.last)stop()
    invalidate()
  }
  if(dirty)paint()
  requestAnimationFrame(animate)
}
for(const [name,entries] of Object.entries(groups)){
  const g=document.createElement('optgroup')
  g.label=name
  for(const [key,[label]] of Object.entries(entries))g.append(new Option(label,key))
  $('case').append(g)
}
$('case').onchange=e=>choose(e.target.value)
for(const b of all('[data-case]'))b.onclick=()=>{
  const s=$('case')
  choose(s.options[(s.selectedIndex+Number(b.dataset.case)+s.length)%s.length].value)
}
for(const b of all('[data-mode]'))b.onclick=()=>{calibrated=b.dataset.mode==='cal';invalidate()}
for(const b of all('[data-lens]'))b.onclick=()=>camera(b.dataset.lens)
for(const b of all('[data-step]'))b.onclick=()=>jump(t+Number(b.dataset.step))
for(const b of all('[data-rate]'))b.onclick=()=>{rate=Number(b.dataset.rate);prevTime=null;selection('rates','rate',b.dataset.rate)}
$('lock').onclick=()=>{
  const c=fieldView.controls
  c.enabled=!c.enabled
  if(!c.enabled)camera('free')
  $('lock').classList.toggle('on',!c.enabled)
  $('lock').textContent=c.enabled?'锁定':'解锁'
  invalidate()
}
$('first').onclick=()=>jump(0)
$('home').onclick=()=>{jump(entry.t);camera(entry.lens)}
$('play').onclick=play
$('seek').oninput=e=>jump(Number(e.target.value)/frameQ)
$('actor').onchange=e=>{selectUnit(+e.target.value,target);camera('side')}
$('target').onchange=e=>{selectUnit(id,+e.target.value);camera('side')}
$('swap').onclick=()=>{selectUnit(target,id);camera('side')}
$('related').onchange=historyList
$('layers').onchange=invalidate
$('help').onclick=()=>{stop();$('guide').showModal()}
const inputs=all('#deploy input')
const fill=values=>inputs.forEach((el,i)=>{el.value=values[i]})
$('edit').onclick=()=>{stop();fill(inputParams);$('warning').textContent='';$('setup').showModal()}
$('reset').onclick=()=>fill(preset())
$('deploy').onsubmit=e=>{
  e.preventDefault()
  try{choose(entry.key,inputs.map(x=>x.valueAsNumber));$('setup').close()}
  catch(err){$('warning').textContent=err.message}
}
for(const b of all('[data-close]'))b.onclick=()=>b.closest('dialog').close()
$('export').onclick=()=>{
  stop();paint()
  const data={format:'combat-lab/2',manifest,input:run.input,key:entry.key,t,id,target,calibrated,
    camera:fieldView.camera.position.toArray(),focus:fieldView.controls.target.toArray(),flags:flags(),
    readings:detail,pose:last.one.layers,wrist:last.one.corrected,tip:last.one.weapon?.tip.toArray(),
    tipDeltaMetresPer384th:measure?.delta,
    separationLowerBound:measure?.gap>0?measure.gap:null,events:run.log,state:report(run.tape.seek(Math.floor(t)))}
  const a=document.createElement('a')
  a.download='lab-'+entry.key+'-'+scale(t)+'.json'
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1500)
}
addEventListener('keydown',e=>{
  if(disabled()||e.altKey||e.ctrlKey||e.metaKey||e.target.tagName==='SELECT')return
  if(e.code==='Space')play()
  else if(e.code==='KeyA'){calibrated=!calibrated;invalidate()}
  else if(e.code==='ArrowLeft'||e.code==='ArrowRight')jump(t+(e.code==='ArrowLeft'?-1:1)*(e.shiftKey?1:.25))
  else if(e.code==='BracketLeft'||e.code==='BracketRight')jump(t+(e.code==='BracketLeft'?-1:1)/frameQ)
  else return
  e.preventDefault()
})
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
$('build').textContent='现行判定 · '+hz+' Hz　/　'+manifest.engine.slice(0,8)
$('versions').textContent='内核 '+manifest.engine+'　实验场 '+manifest.build
choose(Object.hasOwn(catalog,location.hash.slice(1))?location.hash.slice(1):'compact2')
paint()
requestAnimationFrame(animate)
