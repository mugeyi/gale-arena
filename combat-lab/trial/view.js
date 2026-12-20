import {Vector3} from 'three'
import {field} from '../stage.js'
import {trials,mirror} from './cases.js'
import {variants,labels} from './rules.js'
import {run,record,difference} from './run.js'
import {frame} from './sweep.js'
import {disk} from '../infantry/geometry.js'
import {techniques} from '../infantry/edge.js'

const el=id=>document.getElementById(id)
const panels=[],names=['剑盾','长枪','步弓','枪骑','弓骑','主将']
const examples=[
  ['trading','剑盾互击','A','V'],['within','撤出剑距','A','T'],['crossPike','横穿枪线','turn','V'],
  ['answer','持盾还击','plain','V'],['short','贴身出枪','long','V'],['retire','退出短刺','long','V'],
  ['shaft','前排阻挡','A','V'],['lineFight','迎面接战','V','predict']
]
const modes={instant:'单点',cut:'直剑',press:'盾击',compact:'紧凑出剑',counter:'接盾还击',short:'短握',long:'长刺'}
const reasons={start:'起手',lock:'锁向',shield:'盾面拦截',body:'中身',ally:'友军挡路',screen:'前敌挡路',
  shaft:'仅触枪杆',retract:'回抽',angle:'超出角度',range:'超出距离',miss:'扫掠落空',overlap:'开窗重叠',
  side:'枪尖侧擦',cancel:'移动撤令',lost:'目标先亡',interrupted:'阵亡中止'}
let manifest,key,left,right,flipped=false,input,roster,id,target,delta,focus,t=0,playing=false,dirty=true,last=0
const fmt=t=>Number(t.toFixed(3))
const enter=(id,body)=>{el(id).textContent=body}
const actor=i=>i===undefined?'':(roster[i].team?'蓝':'红')+names[roster[i].k]+i
const match=r=>el('all').checked||[id,target].includes(r.id)
const color=(team,txt)=>'<span class="'+(team?'blue':'red')+'">'+txt+'</span>'
function vital(hp){
  const totals=[0,0]
  roster.forEach(u=>{totals[u.team]+=hp[u.id]})
  return '总生命　'+color(0,totals[0])+' / '+color(1,totals[1])
}
const players=(a,b)=>color(roster[a].team,actor(a))+' → '+color(roster[b].team,actor(b))

function entries(r){
  const a=[]
  for(const n of r.notes){
    const {tick,hit,code}=n
    const event=r.log.find(e=>e.tick===tick&&e.id===n.id&&e.target===n.target&&e.damage)
    const desc=code==='shield'&&!variants[r.key].guard?'扇区盾挡':reasons[code]
    const predicted=code==='start'&&n.predicted!==n.distance?' → 预估 '+n.predicted.toFixed(2):''
    const extra=code==='start'?(' · '+n.distance.toFixed(2)+predicted+' m　终点 '+n.end+' / 再动 '+n.ready):
      code==='lock'?' · '+(n.axis*180/Math.PI).toFixed(1)+'°':
      hit?.edge?' · '+techniques[hit.edge.type]:hit?.who!=null&&hit.who!==n.target?' · '+actor(hit.who):''
    const impact=hit?.point?'　接触 '+fmt(hit.t):''
    const text=modes[n.mode]+' '+desc+extra+(event?'　−'+event.damage:'')
    a.push({...n,text,impact,when:hit?.t??tick,main:!['start','lock'].includes(code)})
  }
  for(const e of r.log){
    if(e.kind==='end'||r.notes.some(n=>n.tick===e.tick&&n.id===e.id&&n.block!=null&&n.target===e.target))continue
    const verb=e.kind==='death'?'阵亡':e.kind.endsWith('-block')?'扇区盾挡':
      e.kind==='strike'?'中身':e.kind==='brace'?'成阵刺中':e.kind
    a.push({...e,text:verb+(e.damage?'　−'+e.damage:''),impact:'',when:e.tick,main:true})
  }
  if(r.key==='A'){
    let old=r.tape.seek(0).units
    for(let i=1;i<=r.last;i++){
      const now=r.tape.seek(i).units
      for(const u of now){
        if(u.k>1)continue
        const last=old[u.id]
        if(!last.wind&&u.wind)a.push({tick:i,id:u.id,target:u.aim,text:'起手 · 终点 '+u.animEnd+' / 再动 '+u.ready,when:i})
        if(last.wind&&!u.wind&&!a.some(e=>e.tick===i&&e.id===u.id&&e.main)){
          a.push({tick:i,id:u.id,target:last.aim,
            text:u.cmd?.mode==='move'?'移动撤令':!old[last.aim].hp?'目标先亡':'未命中',when:i,main:true})
        }
      }
      old=now
    }
  }
  return a.sort((x,y)=>x.tick-y.tick||x.id-y.id)
}
function logs(){
  for(const p of panels){
    p.list.replaceChildren()
    p.rows=p.all.filter(match).map(r=>{
      const link=document.createElement('button')
      link.innerHTML='<b>第 '+r.tick+' 步</b><span>'+(r.target==null?actor(r.id):players(r.id,r.target))+'　'+r.text+
        (r.impact?'<span class="note">'+r.impact+'</span>':'')+'</span>'
      link.className=r.main?'':'note'
      link.onclick=()=>{
        if(r.target!=null&&r.id!==id){
          const opt=[...el('focus').options].find(o=>o.value===r.id+'-'+r.target)
          if(opt){el('focus').value=opt.value;focusPair()}
        }
        jump(r.when)
      }
      p.list.append(link)
      return {link,r}
    })
    if(!p.rows.length)p.list.textContent='　这组观察对象没有交手记录'
    p.active=null
  }
}
function focusPair(){
  ;[id,target]=el('focus').value.split('-').map(Number)
  const row=panels[1].all.find(n=>n.main&&n.id===id&&n.target===target)
  focus=row?.when??Math.max(0,delta.hp)
  el('contact').disabled=!row
  el('contact').onclick=()=>jump(focus)
  logs()
  for(const p of panels)p.scene.lens(el('lens').value)
  dirty=true
}
function play(on){
  playing=on
  enter('play',on?'Ⅱ 暂停':'▶ 播放')
  if(on&&t>=input.ticks)t=0
  last=performance.now()
}
function jump(time){
  play(false)
  t=Math.max(0,Math.min(input.ticks,time))
  dirty=true
}
function load(k,l='A',r='V',swap='0'){
  play(false)
  key=Object.hasOwn(trials,k)?k:'trading'
  left=Object.hasOwn(variants,l)?l:'A'
  right=Object.hasOwn(variants,r)?r:'V'
  flipped=swap==='1'
  const source=trials[key].input
  input=flipped?mirror(source):source
  el('flip').setAttribute('aria-pressed',flipped)
  el('case').value=key
  el('time').max=input.ticks
  for(const button of el('examples').children)button.classList.toggle('active',button.dataset.key===key)
  for(const [i,p] of panels.entries()){
    p.select.value=[left,right][i]
    p.r=run(input,p.select.value)
    p.scene.load(p.r)
    if(!i)roster=p.r.tape.seek(0).units
    p.all=entries(p.r)
  }
  delta=difference(...panels.map(p=>p.r))
  el('diff').replaceChildren()
  const diffs=new Map()
  for(const [title,value] of [['位置或朝向',delta.pose],['事件',delta.event],['生命',delta.hp]]){
    diffs.set(value,[...(diffs.get(value)??[]),title])
  }
  for(const [value,titles] of diffs){
    const b=document.createElement('button')
    b.textContent=titles.join('与')+'首次差异 '+(value<0?'无':'第 '+value+' 步')
    b.disabled=value<0
    b.onclick=()=>jump(value)
    el('diff').append(b)
  }
  const choices=new Map()
  for(const p of panels.slice().reverse())for(const n of p.all){
    if(!roster[n.target]||n.target===n.id)continue
    const key=n.id+'-'+n.target
    if(!choices.has(key))choices.set(key,actor(n.id)+' → '+actor(n.target))
  }
  el('focus').replaceChildren(...Array.from(choices,([value,name])=>new Option(name,value)))
  el('lens').value=['shaft','through','depth','opening','crossPike','pass','slide'].includes(key)?'high':
    roster.length>9?'line':'side'
  focusPair()
  jump(focus)
  const route=[key,left,right,+flipped].join('.')
  history.replaceState(null,'','#'+route)
  el('fields').dataset.ready=route
}

function overlay(p,b,now){
  const u=b.units[id],s=u.stroke,v=b.units[target],canvas=p.marks,c=canvas.getContext('2d')
  if(!s||s.cancelled||now<s.end-3||now>s.end||s.target!==target)return
  const f=frame(u,[v],b.tick,now-b.tick+1,b.trial.guard,b.trial.lift)
  const res=p.r.notes.find(n=>n.id===id&&n.start===s.start&&n.hit?.point)
  function project(a){
    const v=new Vector3(...a).project(p.scene.camera)
    return [(1+v.x)*canvas.clientWidth/2,(1-v.y)*canvas.clientHeight/2]
  }
  function line(a,b,color,w,dash=[]){
    c.beginPath();c.moveTo(...project(a));c.lineTo(...project(b));c.setLineDash(dash)
    c.strokeStyle=color;c.lineWidth=w;c.stroke()
  }
  function spot(q,r,color){
    c.beginPath();c.arc(...project(q),r,0,Math.PI*2);c.fillStyle=color;c.fill()
  }
  c.save()
  if(s.axis!=null){
    const origin=f.centre.slice()
    origin[1]+=.1
    line(origin,origin.map((x,i)=>x+f.forward[i]*(s.clip>6?2.85:1.95)),'#ffecaa',2,[5,4])
  }
  for(const bar of f.receivers[0].shield?.rows??[])line(bar.a,bar.b,'#65ffdfcc',2)
  const swept=s.clip===6?disk(f.path).rows:f.parts
  for(const part of swept){
    const shaft=part.part==='shaft',shade=shaft?'#b4bbb9':'#ffce58'
    line(part.a,part.b,'#302818b0',5)
    line(part.a,part.b,shade,shaft?2:3)
  }
  if(s.clip!==6)spot(f.path[2],4,'#fff3bc')
  if(res&&res.hit.t<=now+.00001){
    spot(res.hit.point,10,'#ff624780');spot(res.hit.point,5,'#fff0db');spot(res.hit.point,3,'#ee603e')
  }
  c.restore()
}
function draw(p){
  const r=p.r,opts=variants[r.key],now=Math.min(t,r.last),i=Math.floor(now)
  const {b}=p.scene.draw(now,id,target,true,{feet:true,range:el('proxy').checked&&!opts.sweep,trail:el('trail').checked})
  if(el('proxy').checked&&opts.sweep)overlay(p,b,now)
  const u=b.units[id],s=u.stroke,hp=r.hp[i]
  const state=!hp[id]?'阵亡':s&&now>=s.start&&now<=s.end&&!s.cancelled?
    modes[s.mode]+' · '+(now<s.end-3?(s.axis!=null&&now>=s.end-(opts.lead??3)?'已锁向':'准备'):
      (s.axis!=null?'锁向':'可追转')+(opts.sweep?' / 扫掠':'')):
    u.wind?'起手':u.ready>now?'恢复至第 '+u.ready+' 步':'待机'
  const judged=r.notes.find(n=>n.start===s?.start&&n.id===id&&n.tick<=now&&!['start','lock'].includes(n.code))
  p.tag.textContent=actor(id)+'　'+(judged&&now<s.end&&!s.cancelled&&hp[id]?modes[s.mode]+' · 已结算 / 收招':state)
  p.hp.innerHTML=vital(hp)
  p.vitals.innerHTML=color(roster[id].team,actor(id)+'　'+hp[id])+'　/　'+color(roster[target].team,actor(target)+'　'+hp[target])
  const row=p.rows.findLast(x=>x.r.when<=now+.00001&&x.r.id===id)
  const next=p.rows.find(x=>x.r.when>now&&x.r.id===id)
  const shown=row??next
  p.note.textContent=shown?(row?(row.r.tick>now?'待结算　':''):'即将　')+'第 '+shown.r.tick+' 步　'+shown.r.text+(shown.r.impact??''):'未出手'
  if(row!==p.active){
    for(const x of p.rows)x.link.classList.toggle('active',row===x)
    if(row)p.list.scrollTop=row.link.offsetTop-p.list.offsetTop-45
    else p.list.scrollTop=0
    p.active=row
  }
}
function animate(ms){
  if(playing){
    t=Math.min(input.ticks,t+(ms-last)*.02*Number(el('speed').value))
    if(t>=input.ticks)play(false)
    dirty=true
  }
  last=ms
  if(dirty){
    dirty=false
    el('time').value=t
    el('position').innerHTML='第 '+fmt(t)+' / '+input.ticks+' 步　<small>'+(t/20).toFixed(3)+' s</small>'
    panels.forEach(draw)
  }
  requestAnimationFrame(animate)
}
const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
  new TextEncoder().encode(JSON.stringify(value)))),x=>x.toString(16).padStart(2,'0')).join('')
async function save(){
  const data={format:manifest.format,build:manifest.experiment,trajectory:manifest.trajectory,key,flipped,input,
    t,focus:[id,target],delta}
  data.runs=await Promise.all(panels.map(async({r})=>({...record(r),hash:await digest(r.report)})))
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
  a.download='trial-'+data.key+'-'+data.runs.map(r=>r.branch).join('-')+'.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
async function boot(){
  manifest=await (await fetch('/manifest.json')).json()
  enter('version','LAB 04　/　'+manifest.experiment.slice(0,12))
  let group
  for(const item of Object.values(trials)){
    if(group?.label!==item.group){
      group=document.createElement('optgroup')
      group.label=item.group
      el('case').append(group)
    }
    group.append(new Option(item.title.replaceAll('刀盾','剑盾'),item.key))
  }
  for(const [key,name,a,b] of examples){
    const button=document.createElement('button')
    button.dataset.key=key
    button.textContent=name
    button.onclick=()=>load(key,a,b)
    el('examples').append(button)
  }
  for(let i=0;i<2;i++){
    const node=el('panel').content.firstElementChild.cloneNode(true)
    el('fields').append(node)
    const find=s=>node.querySelector(s),marks=find('.marks'),select=find('select')
    find('span').textContent=i?'右组':'左组'
    for(const [k,name] of Object.entries(labels))select.add(new Option((k.length===1?k+'　':'V 改　')+name,k))
    const scene=field(find('.scene'),marks,()=>{dirty=true})
    panels.push({scene,select,marks,list:el('logs').children[i],hp:find('strong'),
      tag:find('.tag'),vitals:find('.vitals'),note:find('.readout')})
    select.onchange=()=>load(key,...panels.map(p=>p.select.value),String(+flipped))
  }
  const open=()=>load(...location.hash.slice(1).split('.'))
  open()
  addEventListener('hashchange',open)
  el('flip').onclick=()=>load(key,left,right,String(+!flipped))
  el('case').onchange=e=>load(e.target.value,left,right,String(+flipped))
  el('focus').onchange=focusPair
  el('all').onchange=()=>{logs();dirty=true}
  el('reset').onclick=el('lens').onchange=()=>panels.forEach(p=>p.scene.lens(el('lens').value))
  el('time').oninput=e=>jump(e.target.valueAsNumber)
  el('zero').onclick=()=>jump(0)
  el('play').onclick=()=>play(!playing)
  el('guide').onclick=()=>{play(false);el('help').showModal()}
  el('save').onclick=save
  el('proxy').onchange=el('trail').onchange=()=>{dirty=true}
  for(const b of document.querySelectorAll('[data-move]'))b.onclick=()=>jump(t+Number(b.dataset.move))
  addEventListener('keydown',e=>{
    if(el('help').open||e.target.matches('input,select'))return
    if(e.key===' '){e.preventDefault();play(!playing)}
    if(['ArrowLeft','ArrowRight'].includes(e.key)){
      e.preventDefault()
      jump(t+(e.key==='ArrowLeft'?-1:1)*(e.shiftKey?1:.0625))
    }
  })
  el('load').hidden=true
  requestAnimationFrame(animate)
}
boot().catch(e=>{el('load').textContent='载入失败　'+e.message;console.error(e)})
