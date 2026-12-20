import {suite,commandCases,commandRun,encounter} from './fixtures.js'
import {compare,modes,names} from './judge.js'
import {bladeContact,techniques} from './edge.js'
import {field} from '../stage.js'
import {plot} from './plot.js'
import {report} from '../../sim.js'
const el=id=>document.getElementById(id)
const all=q=>[...document.querySelectorAll(q)]
const json=async path=>{
  const r=await fetch('/'+path+'.json')
  if(!r.ok)throw Error(path)
  return r.json()
}
const digest=async o=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(o))))]
  .map(n=>n.toString(16).padStart(2,'0')).join('')
const pad=k=>String(k).padStart(2,'0')
const fixed=t=>Number(t.toFixed(4))
const when=h=>h?.t==null?'':(h.t>0?'+':'')+Number((h.t*50).toFixed(1))+' ms'
const part={blade:'剑刃近段',edge:'剑刃远段',press:'盾击',shaft:'枪杆',point:'枪尖'}
const mark=h=>h?.initial?'开窗已重叠':h?.graze?'边界待核':h?.part?part[h.part]:''
const kind=k=>k===0?'主将':k===6?'盾击':k<6?'直剑':'长枪'
const displayName=(h,mode)=>!h?'未复测':(!h.point?names[h.code]:
  names[h.code]+' · '+h.who+' 号 · '+when(h)+(mode==='instant'?'':h.initial?' *':''))
const title={mounted:'主将 · 骑乘挥剑',dismounted:'主将 · 失马后出剑'}
const entries=[...Object.values(suite),...Object.keys(commandCases).map(key=>({key,title:title[key],group:'主将旁证'}))]
let table,manifest,poses,stats,scene,key,index,mode,run,windows,win,current,witness,result,hits,edge
let playing=false,dirty=true,t=0,last=0
const flags=()=>Object.fromEntries(all('#layers input').map(i=>[i.name,i.checked]))
const setTime=x=>{
  t=Math.max(-3,Math.min(1,x))
  el('time').value=t
  dirty=true
}
function play(on){
  playing=on
  el('play').textContent=on?'Ⅱ 暂停':'▶ 播放'
  if(on&&t>=1)setTime(-3)
  last=performance.now()
}
function jump(x){play(false);setTime(x)}
function frame(time){
  if(playing){
    setTime(t+(time-last)*Number(el('rate').value)/50)
    if(t>=1)play(false)
  }
  last=time
  if(dirty){
    dirty=false
    const f=flags(),v=scene.draw(win.w+t,win.id,win.target,true,{...f,feet:true})
    plot(el('overlay'),scene.camera,win,table,witness,modes[mode],hits,f,t)
    el('clock').textContent='第 '+(win.w+t).toFixed(3)+' 步   '+when({t})
    all('#lens button').forEach(b=>b.classList.toggle('on',b.dataset.view===v.mode))
    el('field').dataset.ready=key+'.'+index+'.'+mode
  }
  requestAnimationFrame(frame)
}
function card(style,label,status,description,at){
  const b=document.createElement('button')
  b.className='card '+style
  b.innerHTML='<div class="row"><b>'+label+'</b><strong>'+status+'</strong></div><p>'+description+'</p>'
  b.onclick=()=>jump(at??0)
  el('cards').appendChild(b)
}
function blade(value){
  if(!value)return ''
  const type=techniques[value.type]
  const form=['thrust','trueEdge','falseEdge'].includes(value.type)?' · '+value.form:''
  return type+form+(value.type==='thrust'?'　轴向占比 '+Math.round(100*value.tipRatio)+'%':
    value.type==='flat'&&value.edgeRatio>.5?'　侧面先触':'　刃向占比 '+Math.round(100*value.edgeRatio)+'%')
}
function populate(){
  win=windows[index]
  current=entries.find(x=>x.key===key)
  witness=poses[key+'.'+index]
  const cmd=!!win.commander
  if(cmd&&mode==='locked')mode='window'
  result=cmd?{A:win.A}:compare(win,table)
  const pair=result[mode],obs=witness?.[mode]
  hits={B:pair?.B,C:pair?.C,pose:obs?.hit}
  edge=cmd?null:bladeContact(win,table,hits.C,modes[mode])
  el('case').value=key
  el('action').value=String(index)
  el('count').textContent=(entries.indexOf(current)+1)+' / '+entries.length
  el('detail').textContent=(cmd?witness.clip.split('/')[0]:kind(win.clip)+' '+pad(win.clip))+'　·　'+win.id+' 号 → '+win.target+' 号　·　W '+win.w
  el('title').textContent=key==='variants'?'剑盾六式':current.title
  el('distance').textContent='结算中心距 '+win.distance.toFixed(3)+' m'
  el('cards').replaceChildren()
  const a=result.A
  card('a','A　现行判定',a.code==='miss'?'落空':names[a.code],
    '第 '+win.w+' 步　·　'+(a.damage?'事件伤害 '+a.damage+'　·　':'')+a.kind,0)
  if(!cmd)for(const k of ['B','C']){
    const h=hits[k]
    let text=h.point?[part[h.part],h.who+' 号',when(h),mode!=='instant'&&h.initial?'开窗已重叠':h.graze?'边界待核':''].filter(Boolean).join('　·　'):
      win.invalid?'沿用原资格限制':'观察区间内没有接触'
    if(h.behindShield)text+='　·　盾已压杆'
    if(k==='C'&&edge)text+='<br>'+blade(edge)
    card(k.toLowerCase(),k==='B'?'B　简化扫掠':'C　离线轨迹',names[h.code],text,h.t)
  }
  el('sampleCount').textContent=witness?'64 份 / 步':'未采样'
  el('witness').disabled=!witness
  el('witness').innerHTML=witness?'<div class="row"><b>'+displayName(obs?.hit,mode)+'</b><span>'+witness.clip.split('/')[0]+'</span></div>':
    '该出手没有单独的情境复测'
  const notes=[]
  if(mode==='locked')notes.push('攻击轴固定在第 '+(win.w-2)+' 步。情境栏仅供参考，原动画仍跟随目标。')
  if(witness){
    if(obs){
      el('witness').onclick=()=>jump(obs.hit.t??0)
      if(obs.unstable)notes.push('<em>'+(obs.bridge?'接触落在姿态跳变区间，不作入射证据。':'窗口内有姿态跳变，单列复查。')+'</em>')
      if(obs.edge)notes.push('<em>'+blade(obs.edge)+'</em>。'+
        (obs.edge.candidate&&!obs.unstable?'符合候选条件，未改伤害。':obs.hit.code==='shield'?'接盾不等于伤人。':obs.hit.initial?'开窗已重叠，入射角待核。':'未取得明确的刃击或刺入证据。'))
      if(obs.hit.graze)notes.push('接近求交容差，按边界样本保留。')
    }else{
      el('witness').innerHTML='锁轴为假设，查看原动作'
      el('witness').onclick=()=>switchMode('window')
    }
    const bound=witness.mark[win.id].separationBound
    if(bound>0)notes.push('W 时武器与原目标身体'+(witness.mark[win.target].shield?'及盾面':'')+'至少分离 '+(100*bound).toFixed(1)+' cm。')
    if(witness.deviation)notes.push('标准轨迹与本场'+(win.clip===6?'盾心':'尖端')+'的均方根偏差 '+(100*witness.deviation.rms).toFixed(1)+' cm。')
    if(cmd)notes.push('主将独立观察，未套用步兵判定。'+(key==='dismounted'?'第 104 步失马，134 步站起。':'对手持枪，主将未装备盾。'))
  }else notes.push(win.invalid?'本次出手没有有效结算资格。':'本场仅抽测部分出手。')
  if(win.clip===6)notes.push('06 用盾面测试压迫接触，未判为剑斩。')
  if(mode==='early')notes.push('提前两步追溯接触，仅用于检查开窗重叠。')
  if(mode==='window'&&[hits.B,hits.C,hits.pose].some(h=>h?.initial))notes.push('切换「提前观察」可追溯更早接触。')
  el('notes').innerHTML=notes.map(s=>'<p>'+s+'</p>').join('')
  const m=modes[mode]
  el('band').style.left=(m.from+3)*25+'%'
  el('band').style.width=(m.to-m.from)*25+'%'
  el('markers').replaceChildren()
  for(const [i,k] of ['A','B','C','pose'].entries()){
    const h=i?hits[k]:{t:0}
    if(h?.t==null)continue
    const node=document.createElement('i')
    node.className=['a','b','c','d'][i]
    node.style.left=(h.t+3)*25+'%'
    node.style.height=(i?9:24)+'px'
    node.style.top=[3,0,20,10][i]+'px'
    el('markers').appendChild(node)
  }
  all('#modes button').forEach(b=>{
    b.classList.toggle('on',b.dataset.mode===mode)
    b.disabled=b.dataset.mode==='locked'&&cmd
  })
  for(const k of ['B','C','pose'])el('layers').querySelector('[name='+k+']').parentElement.hidden=k==='pose'?!witness:cmd
  history.replaceState(null,'','#'+[key,index,mode].join('.'))
  el('foot').textContent='独立实验场　·　'+stats.all.n+' 次有效出手　·　20 Hz　·　'+manifest.experiment.slice(0,9)
  dirty=true
}
function choose(name,i=0,m='window'){
  play(false)
  key=entries.some(e=>e.key===name)?name:'shaft'
  const match=title[key]?commandRun(key):encounter(suite[key].input)
  run=match.run;windows=match.windows
  index=windows[i]?Number(i):0
  mode=Object.hasOwn(modes,m)?m:'window'
  el('action').replaceChildren(...windows.map((w,j)=>new Option('第 '+w.w+' 步　'+w.id+' → '+w.target+'　'+
    (w.invalid?names[w.invalid]:w.commander?'主将':kind(w.clip)+' '+pad(w.clip)),j)))
  scene.load(run)
  scene.lens(['through','shaft','depth','both','opening'].includes(key)?'high':'side')
  populate()
  jump(0)
}
function switchMode(m){mode=m;populate();jump(m==='instant'?0:(hits.C?.t??hits.pose?.t??0))}
async function saveRecord(){
  const data={format:manifest.format,build:manifest.experiment,table:manifest.table,key,index,mode,t:fixed(win.w+t),
    input:run.input,window:win,result,edge,witness,report:await digest(report(run.tape.seek(run.last)))}
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
  link.download='infantry-'+key+'-'+index+'.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
async function boot(){
  ;[manifest,table,poses,stats]=await Promise.all(['manifest','table','observed','summary'].map(json))
  if(table.format!=='infantry-straight/1'||table.source!==manifest.source||manifest.table!==await digest(table)||
    manifest.experiment!==stats.build)throw Error('轨迹版本不一致')
  let group
  for(const e of entries){
    if(group?.label!==e.group){
      group=document.createElement('optgroup');group.label=e.group;el('case').appendChild(group)
    }
    group.appendChild(new Option(e.key==='variants'?'剑盾六式':e.title,e.key))
  }
  scene=field(el('stage'),el('overlay'),()=>{dirty=true})
  const open=()=>choose(...location.hash.slice(1).split('.'))
  open()
  addEventListener('hashchange',open)
  el('case').onchange=e=>choose(e.target.value)
  for(const k of ['prev','next'])el(k).onclick=()=>choose(entries[(entries.indexOf(current)+(k==='prev'?-1:1)+entries.length)%entries.length].key)
  el('action').onchange=e=>{index=Number(e.target.value);populate();jump(0);scene.lens('side')}
  el('time').oninput=e=>jump(e.target.valueAsNumber)
  el('play').onclick=()=>play(!playing)
  el('anchor').onclick=()=>jump(0)
  el('layers').onchange=()=>{dirty=true}
  el('save').onclick=saveRecord
  el('help').onclick=()=>{play(false);el('guide').showModal()}
  all('#lens button').forEach(b=>b.onclick=()=>scene.lens(b.dataset.view))
  all('#modes button').forEach(b=>b.onclick=()=>switchMode(b.dataset.mode))
  all('[data-shift]').forEach(b=>b.onclick=()=>jump(t+Number(b.dataset.shift)))
  addEventListener('keydown',e=>{
    if(el('guide').open||e.target.matches('input,select'))return
    if(e.key===' '){e.preventDefault();play(!playing)}
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
      e.preventDefault();jump(t+(e.key==='ArrowRight'?1:-1)*(e.shiftKey?1:.0625))
    }
  })
  el('load').hidden=true
  requestAnimationFrame(frame)
}
boot().catch(e=>{el('load').textContent='载入失败　'+e.message;console.error(e)})
