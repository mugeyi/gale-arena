import {metrics} from './stats.js'

export function decision(n,actor){
  const words={assign:()=> '分配齐射 · 原目标 '+actor(n.from),lane:()=> '前方受阻 · 转离 '+actor(n.from),
    loft:()=> '抛射 · 飞行 '+n.base+' → '+n.flight+' 步',
    reset:()=> '受阻恢复 · 再动 '+n.was+' → '+n.ready+' 步',
    break:()=> '受 '+actor(n.by)+' 一击 −'+n.amount+' · 中断至 '+n.ready+' 步'}
  return {...n,text:words[n.code](),impact:'',when:n.tick,main:true}
}
export function choose(r,fallback){
  const interrupt=r.notes.find(n=>n.code==='break')
  if(interrupt)return interrupt
  const target=r.notes.find(n=>n.balance&&['lane','assign','loft'].includes(n.code))
  if(target)return r.notes.find(n=>n.field&&n.id===target.id&&n.target===target.target&&n.hit&&n.tick>=target.tick)??target
  return fallback(r)
}

const fmt=t=>t==null?'—':(t/20).toFixed(2)+' s'
const fmtValue=x=>typeof x==='number'?String(Math.round(x*10)/10):x
const traits=['合计','红方','蓝方']
export function initBoard(panel,index,jump){
  const box=document.createElement('div')
  box.className='ledger'
  box.innerHTML='<div class="score"></div><div class="pulse"><svg viewBox="0 0 600 48" preserveAspectRatio="none" aria-hidden="true"></svg></div><div class="pin"></div>'
  document.getElementById('boards').append(box)
  const path=box.querySelector('svg'),pulse=box.querySelector('.pulse'),score=box.querySelector('.score')
  pulse.title='红蓝两军人员生命占开局的比例，点选定位'
  pulse.onclick=e=>jump(panel.r.last*(e.clientX-pulse.getBoundingClientRect().left)/pulse.clientWidth)
  const pin=box.querySelector('.pin')
  let done,first,cursor,cache
  panel.scoreStart=()=>{
    const r=panel.r
    first=r.tape.seek(0)
    done=metrics(first,r.report,r.tape.events,r.notes)
    panel.totals=done
    const curves=[0,1].map(team=>{
      const ids=first.units.filter(u=>u.team===team).map(u=>u.id)
      const sum=hp=>ids.reduce((a,id)=>a+hp[id],0),base=sum(r.hp[0])
      const line=r.hp.map((hp,i)=>(i*600/r.last).toFixed(2)+','+(44-40*sum(hp)/base).toFixed(2)).join(' ')
      return '<polyline points="'+line+'" class="faction'+team+'"/>'
    })
    path.innerHTML='<path d="M0 24H600" class="half"/>'+curves.join('')+'<line y1="0" y2="48" class="cursor"/>'
    cursor=path.lastElementChild
    cache=null
    pin.replaceChildren()
    for(const [title,t] of [['首伤',done.first],['首亡',done.death],['损血 25%',done.quarter],['终点',r.last]]){
      const node=document.createElement('button')
      node.textContent=title+' '+fmt(t)
      node.disabled=t==null
      node.onclick=()=>jump(t)
      pin.append(node)
    }
  }
  panel.scoreShow=now=>{
    const r=panel.r,step=Math.floor(now),x=600*now/r.last
    cursor.setAttribute('x1',x);cursor.setAttribute('x2',x)
    const live=document.getElementById('liveStats').checked
    const side=Number(document.getElementById('faction').value)
    const k=(live?step:r.last)+'/'+side
    if(k===cache)return
    cache=k
    const m=live?metrics(first,r.report,r.tape.events,r.notes,step):done
    const z=side?m.teams[side-1]:m
    const cells=[['箭中 / 离弦',z.land+' / '+z.fire],['友军挡箭',z.stopped],['人员伤害',z.people],['战马伤害',z.horse],
      ['箭伤',z.arrow+z.arrowMount],['冲锋伤害',z.charge+z.chargeMount],['过量伤害',z.waste],
      ['阵亡 / 倒马',z.deaths+' / '+z.falls]]
    score.innerHTML='<div class="scope"><b>'+(index?'右':'左')+' · '+r.key+'　'+traits[side]+'</b><span>'+
      (side?'造成伤害 · 己方损失':'齐射峰值 '+m.peak+'　打断 '+(m.flags.break??0)+'　改射 '+((m.flags.assign??0)+(m.flags.lane??0)))+'</span></div>'+
      cells.map(([name,val])=>'<div><span>'+name+'</span><b>'+fmtValue(val)+'</b></div>').join('')
  }
}
