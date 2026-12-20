import {check,int,array,obj,absent,na,unknown,indexed,numeric} from './facts.js'

const equipment=new Set(['draw-sword','draw-bow','draw-lance','bow-ready','sword-ready','lance-ready','kit-cancel'])
const transitions=new Set(['mount-down','mount-loose','unseated','on-foot','death'])
const hitPattern=/^(strike|cut|brace|checked|charge|arrow)(-mount|-block)?$/
const footHP=[110,86,67]

export function gesture(m,units) {
  const direct=m.gesture
  const ref='/mounts/'+m.id+'/gesture'
  const result={ref,exit:m.exit??na,owner:m.owner,mount:m.id,phase:'X',direct:direct??(m.exit?unknown:na)}
  if(!m.exit || !obj(direct)) return {...result,derived:m.exit?unknown:na}
  const {animEnd:end,pre,aim}=direct
  if(end===-100) return {...result,derived:{status:'sentinel',start:na}}
  if([end,pre,aim].some(v=>v==null)) return {...result,derived:unknown}
  const start=end-pre+1
  if(!int(end)||!int(pre)||!pre||start<=0||start>m.exit||!int(aim)||!units[aim]||
    units[aim].team===m.team||(units[aim].dead && units[aim].dead<start))
    return {...result,derived:{status:'invalid',start:unknown}}
  return {...result,derived:{source:'S2',precision:'conditional',start,
    status:end<m.exit?'past':end===m.exit?'due':'possiblyPending',release:unknown}}
}
export function damageTotal(hits) {
  const blank=()=>({hits:0,raw:0,loss:0,over:0,proportional:0})
  const out={person:blank(),mount:blank()}
  for(const h of hits) if(h.damage) {
    const a=out[h.damage.channel]
    a.hits++
    for(const k of ['raw','loss','over','proportional']) a[k]+=h.damage[k]
  }
  return out
}

function checkZero(first,dead,recorded,path,event) {
  const tick=first.tick??0
  check(dead===tick && (recorded??0)===tick,path,
    (tick?first.ref+' 首次归零步 '+tick:'未归零')+'，dead='+dead+'，'+event+'='+(recorded??0))
}

export function eventIndex({units,mounts,tick,events,result}) {
  check(array(events),'/events')
  const life=units.map(u=>u.capacity??footHP[u.k]), horses=mounts.map(m=>m.capacity)
  const people=units.map(()=>[]), groups=new Map(), warnings=[]
  const timeline=[], marks=units.map(()=>({}))
  const firstZero={person:units.map(()=>absent),mount:mounts.map(()=>absent)}
  let last=0, ending=false
  for(const [i,raw] of events.entries()){
    const ref='/events/'+i
    check(array(raw)&&int(raw[0],tick)&&raw[0]>0&&raw[0]>=last&&!ending&&typeof raw[1]==='string',ref)
    const [t,type,a,b,amount,extra,penalty,horse]=raw
    last=t
    const e={index:i,ref,tick:t,type,raw,phase:'X'}
    timeline.push(e)
    if(type==='end'){
      check(result && t===tick&&a===result.winner&&b===result.reason,ref,'终局不符')
      ending=true
      continue
    }
    const hit=hitPattern.exec(type)
    if(!hit && type!=='fire'&&!equipment.has(type)&&!transitions.has(type)){
      e.unknown=true
      e.phase=unknown
      warnings.push({ref,issue:'未识别事件，保留原序，相关统计仅覆盖已识别事件'})
      continue
    }
    check(int(a,units.length-1),ref+'/2')
    const u=units[a]
    e.actor=a
    e.team=u.team
    people[a].push(e)
    if(!hit && type!=='fire'){
      check(!u.dead||u.dead>=t,ref+'/2')
      if(equipment.has(type)){
        e.phase=type==='kit-cancel'?'X':'R'
        if(type.startsWith('draw-')){
          check(typeof extra==='string',ref+'/5')
          e.reason=extra
        }
        continue
      }
      check(!marks[a][type],ref,'重复退出或恢复')
      // In v10 and v11 all damage entries precede exits, even for simultaneous casualties.
      if(type==='death') check(!life[a],ref,'死亡记录早于人员生命归零')
      if(type==='mount-down'||type==='mount-loose')
        check(!marks[a].death && (type==='mount-down'?!horses[u.mount]:!life[a] && horses[u.mount]>0),
          ref,'坐骑退出须在对应归零后、骑手死亡记录前')
      if(type==='unseated') check(marks[a]['mount-down']===t && life[a]>0,ref,'须先记录同步倒马且骑手生还')
      marks[a][type]=t
      if(type!=='death') {
        check(u.mount!=null,ref+'/2')
        e.mount=u.mount
      }
      if(type==='on-foot') {
        check(int(extra,1),ref+'/5')
        e.phase='R'
        e.kit=extra
      }
      continue
    }
    check(int(b,units.length-1)&&units[b].team!==u.team,ref+'/3')
    people[b].push(e)
    // A projectile can arrive after its shooter has already died.
    check(hit?.[1]==='arrow'||!u.dead||u.dead>=t,ref+'/2')
    e.attacker=a
    e.otherTeam=units[b].team
    if(!hit){
      e.phase='K'
      e.designated=b
      continue
    }
    e.victim=b
    const mounted=hit[2]==='-mount'
    const entity=mounted?units[b].mount:b, pool=mounted?horses:life
    const rawDamage=mounted?horse:amount
    check(entity!=null && int(rawDamage)&&rawDamage>0 && (mounted?amount===0:horse===undefined),ref,'伤害通道或数额无效')
    check(!units[b].dead||units[b].dead>=t,ref+'/3')
    const victim=marks[b]
    check(!victim.death && victim['mount-down']!==t && victim['mount-loose']!==t,
      ref,'同一步伤害不能晚于受害者退出记录')
    if(mounted) check(!mounts[entity].exit||mounts[entity].exit>=t,ref+'/3')
    const loss=Math.min(pool[entity],rawDamage)
    pool[entity]-=loss
    const channel=mounted?'mount':'person'
    // First exhaustion in ledger order, not attribution of a synchronous kill.
    if(loss>0 && pool[entity]===0) firstZero[channel][entity]={tick:t,ref}
    e.damage={channel,entity,raw:rawDamage,loss,over:rawDamage-loss}
    e.attack=hit[1]
    e.blocked=hit[2]==='-block'
    if(hit[1]==='charge') {
      check(numeric(extra),ref+'/5')
      e.approach=extra
    }
    if(penalty!=null) e.penalty=penalty
    const key=[t,channel,entity].join('/')
    if(!groups.has(key)) groups.set(key,{raw:0,loss:0,items:[]})
    const group=groups.get(key)
    group.items.push(e.damage)
    group.raw+=rawDamage
    group.loss+=loss
  }
  check(ending===!!result,'/result','结束事件缺失或多余')
  for(const g of groups.values()) for(const d of g.items)
    d.proportional=d.raw*g.loss/g.raw

  for(const u of units){
    const ref='/units/'+u.id, m=mounts[u.mount], seen=marks[u.id]
    check(u.hp===life[u.id],ref+'/hp','人员生命与已识别伤害不符')
    checkZero(firstZero.person[u.id],u.dead,seen.death,ref+'/dead','death')
    if(!m) continue
    check(m.hp===horses[m.id],'/mounts/'+m.id+'/hp','坐骑生命与已识别伤害不符')
    checkZero(firstZero.mount[m.id],m.dead,seen['mount-down'],'/mounts/'+m.id+'/dead','mount-down')
    const loose=m.dead?0:u.dead
    check(m.loose===loose && (seen['mount-loose']??0)===loose &&
      (m.exit??0)===(m.dead||loose) && u.mounted===!m.exit && (!u.dead||m.exit<=u.dead),
      '/mounts/'+m.id+'/exit','坐骑退出步、活马离场或骑手死亡步矛盾，owner='+u.id)
    const fall=m.dead && u.dead!==m.dead?m.dead:0
    check(u.fall===fall && (seen.unseated??0)===fall,ref+'/fall','仅失马生还者同一步落马，预期 '+fall)
    check(u.up===(seen['on-foot']??0) && (!u.up||fall&&u.up>fall),ref+'/up','起身记录与落马步矛盾')
  }
  return {timeline,people,firstZero,warnings,find:indexed(timeline,['index','ref','attacker','victim','type','tick'])}
}

export function resources(team,units,mounts,timeline) {
  const own=units.filter(u=>u.team===team), lord=own.find(u=>u.k===5)
  const personal=timeline.filter(e=>e.victim===lord.id)
  const first=channel=>{
    const h=personal.find(e=>e.damage.channel===channel)
    return h?{tick:h.tick,ref:h.ref}:absent
  }
  let n=own.length-1
  const ordinary=[{tick:0,alive:n}]
  for(const e of timeline) if(e.type==='death'&&e.team===team&&e.actor!==lord.id){
    n--
    ordinary.push({tick:e.tick,alive:n,ref:e.ref})
  }
  const zero=ordinary.find(x=>x.alive===0)
  const m=mounts[lord.mount]
  return {team,ordinary,firstZero:zero?{...zero,remainingSeconds:(2400-zero.tick)/20}:absent,
    lord:{id:lord.id,hp:lord.hp,mount:lord.mount,mountHP:m.hp,firstPerson:first('person'),
      firstHorse:first('mount'),fall:lord.fall||absent,up:lord.up||absent,dead:lord.dead||absent},
    dealt:damageTotal(timeline.filter(e=>e.team===team)),
    received:damageTotal(timeline.filter(e=>e.otherTeam===team))}
}
