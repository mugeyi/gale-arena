import {check,roles,int,array,obj,numeric,identities,outcome,na,absent,missing,unseen,eq,inRange} from './facts.js'
import {eventIndex,resources,damageTotal,gesture} from './events.js'
import {history} from './groups.js'

function roster(f) {
  const {units,mounts,counts,tick}=f
  check(array(counts,2)&&counts.every(c=>array(c,5)&&c.every(n=>int(n,49))&&c.reduce((a,b)=>a+b,0)<=49),'/counts')
  check(array(units)&&array(mounts),'/units')
  let id=0
  for(const [team,list] of counts.entries()){
    let idx=0
    for(const [k,n] of [...list,1].entries()) for(let j=0;j<n;j++){
      const u=units[id], ref='/units/'+id
      check(u?.id===id&&u.team===team&&u.k===k&&u.j===j&&u.idx===idx,ref,'人员编号或编制矛盾')
      check(int(u.hp)&&int(u.dead,tick)&&numeric(u.x)&&numeric(u.z),ref+'/hp')
      check(u.cmd===null||obj(u.cmd)&&u.cmd.id===id&&int(u.cmd.target,units.length-1)&&
        int(u.cmd.group,f.plans[team].rules.length-1)&&f.plans[team].rules[u.cmd.group]?.mode===u.cmd.mode,ref+'/cmd')
      if(k>=3) check(int(u.mount)&&mounts[u.mount]?.owner===id&&int(u.capacity)&&u.capacity>0,ref+'/mount')
      else check(u.mount==null&&u.capacity==null,ref+'/mount')
      id++
      idx++
    }
  }
  check(units.length===id,'/units','名册长度有误')
  for(const [i,m] of mounts.entries()){
    check(m?.id===i && int(m.owner)&&units[m.owner]?.mount===i&&m.team===units[m.owner].team&&
      int(m.capacity)&&m.capacity>0&&int(m.hp,m.capacity),'/mounts/'+i,'坐骑编号、owner 或生命矛盾')
  }
}
// Inclusive saved prefix. An empty filter result is distinct from no intersection.
function windowFor(q,info){
  const from=q.tick??q.from??0, to=q.tick??q.to??Math.max(from,info.tick)
  const observed=from<=info.tick?{from,to:Math.min(to,info.tick)}:null
  const range={requested:{from,to},observed,extent:!observed?'outside':to>info.tick?'partial':'full'}
  if(to>info.tick) range.beyondSave=info.result?
    missing('exited','比赛已结束，超出终局步 '+info.tick):missing('notCollected','中途文件仅保存至 '+info.tick+' 步')
  return range
}
function coverage(range,n,assignments){
  if(!range.observed) return {...range,...range.beyondSave,count:range.beyondSave,
    ...(assignments===undefined?{}:{assignments:range.beyondSave})}
  const count=n+(assignments??0)
  return {...range,count,...(assignments===undefined?{}:{assignments}),
    matches:count?'observed':'none',
    ...(range.beyondSave?missing('partial','仅统计实际覆盖区间'):
      count?{quality:'observed'}:missing('none','覆盖区间内无匹配记录'))}
}
function background(range,u,rows,events){
  if(!range.observed) return range.beyondSave
  const {from}=range.observed
  if(!from) return missing('notApplicable','初态之前无决策拍')
  if(u.dead && u.dead<from) return {...missing('exited','窗口前已阵亡'),outsideWindow:true,
    tick:u.dead,ref:events.find(e=>e.type==='death').ref}
  // A G row at t can only apply starting at t+1. Do not skip an unassigned beat.
  const row=rows.findLast(a=>a.tick<from)
  return row?{outsideWindow:true,...row}:unseen
}
export async function single(f){
  const {version,movementVersion,ruleset,plans,units,mounts,tick,result,seed,slopes,counts,memory,arrows}=f
  const feedback=version===17
  const expanded=feedback||version===16
  const coordinated=expanded||version===15
  const advanced=coordinated||version===14
  const tactical=advanced||version===13
  const extended=version===12||tactical
  const current=version===11||extended
  check(feedback?f.api==='gale-plan/11':expanded?f.api==='gale-plan/10':coordinated?f.api==='gale-plan/9':advanced?f.api==='gale-plan/8':tactical?f.api==='gale-plan/7':extended?f.api==='gale-plan/6':!Object.hasOwn(f,'api'),'/api','策略版本不符')
  check((current||version===10)&&ruleset===63,'/version','只接受正式 v11 至 v17 或历史 v10、ruleset 63')
  check(current ? f.combatVersion===2 : !Object.hasOwn(f,'combatVersion'),'/combatVersion','战斗版本不符')
  check(!Object.hasOwn(f,'trial')&&!Object.hasOwn(f,'notes'),'/version','不接受实验或轨迹文件')
  check(movementVersion===1||(!current&&movementVersion===undefined),'/movementVersion','未知移动版本')
  check(int(tick,2400)&&int(seed,4294967295)&&typeof slopes==='boolean','/tick','保存步、种子或坡速无效')
  const flags={}
  for(const k of ['rankTurns','rankMerge','rankReturn','bypass']) if(Object.hasOwn(f,k)){
    check(f[k]===true,'/'+k)
    flags[k]=true
  }
  check(!flags.rankReturn||flags.rankTurns,'/rankReturn')
  check(array(plans,2),'/plans')
  const players=await identities(plans,'/plans',expanded?2048:advanced?512:extended?128:32,tactical,advanced,coordinated,expanded,feedback)
  check(feedback===plans.some(p=>p.planner?.feedback===true),'/plans','战果策略版本不符')
  check(feedback===Object.hasOwn(f,'credit'),'/credit')
  if(feedback) check(array(f.credit,units?.length)&&f.credit.every(r=>obj(r)&&int(r.lastDamage)&&int(r.lastHorseDamage)&&int(r.lastHits)),'/credit')
  if(!feedback) check(expanded===plans.some(p=>p.planner?.capacity==='expanded'),'/plans','扩容策略版本不符')
  if(!expanded) check(coordinated===plans.some(p=>!!p.planner?.coordination),'/plans','协同策略版本不符')
  roster(f)
  check(array(memory,2)&&memory.every(r=>array(r,extended?64:16)&&r.every(numeric)),'/memory')
  check(tactical===Object.hasOwn(f,'tactics'),'/tactics')
  if (tactical) {
    check(array(f.tactics,2)&&f.tactics.some(x=>x!==null),'/tactics')
    for(const [t,state] of f.tactics.entries()){
      if(state===null && !plans[t].unitProgram && !plans[t].planner) continue
      const path='/tactics/'+t
      check(array(state,6),path)
      for(const [k,rows] of state.entries()) check(array(rows,k===5?1:counts[t][k])&&
        rows.every(r=>obj(r)&&typeof r.tag==='string'&&(r.tag===''||/^[\p{L}_][\p{L}\p{N}_]{0,31}$/u.test(r.tag))&&
        array(r.memory,16)&&r.memory.every(v=>numeric(v)&&Math.abs(v)<=1e6)),path+'/'+k)
    }
  }
  check(advanced===Object.hasOwn(f,'tables'),'/tables')
  if(advanced){
    check(array(f.tables,2)&&plans.some(p=>p.planner),'/tables')
    for(const [t,values] of f.tables.entries()){
      const path='/tables/'+t
      if(!plans[t].planner){check(values===null,path);continue}
      const decl=plans[t].planner.tables??[]
      check(array(decl)&&array(values,decl.length),path)
      const maxCells=plans[t].planner.capacity==='expanded'?32768:8192
      let total=0
      for(const [i,entry] of decl.entries()){
        check(array(entry,2),path+'/'+i)
        const count=array(entry[1])?entry[1].length:entry[1]
        check(int(count,maxCells)&&count>0&&array(values[i],count)&&
          values[i].every(x=>numeric(x)&&Math.abs(x)<=1e6),path+'/'+i)
        total+=count
      }
      check(total<=maxCells,path)
    }
  }
  check(array(arrows),'/arrows')
  for(const [i,a] of arrows.entries()) check(obj(a)&&int(a.id,units.length-1)&&int(a.start,tick)&&
    int(a.end)&&a.end>tick&&[a.sx,a.sz,a.x,a.z].every(numeric),'/arrows/'+i)
  if(current) for(const [i,a] of arrows.entries()){
    const p=a.flight, point=v=>array(v,3)&&v.every(numeric)
    check(obj(p)&&point(p.start)&&point(p.end)&&point(p.departure)&&numeric(p.rise)&&
      int(p.target,units.length-1)&&units[p.target].team!==units[a.id].team&&
      int(p.draw,a.start)&&typeof a.riding==='boolean'&&int(a.power),
      '/arrows/'+i+'/flight','V2 在途箭缺失轨迹或目标不符')
  }
  const dead=units.filter(u=>u.k===5&&u.dead)
  if(result===null) check(!dead.length&&tick<2400,'/result')
  else {
    outcome(result,'/result')
    check(result.tick===tick&&dead.every(u=>u.dead===tick)&&
      result.reason===['timeout','commander','both'][dead.length]&&
      (dead.length!==1||result.winner===1-dead[0].team),'/result','主帅状态矛盾')
  }
  const log=eventIndex(f)
  const groups=history(f)
  const info={version,...(extended?{api:f.api}:{}),...(current?{combatVersion:f.combatVersion}:{}),ruleset,...(movementVersion===1?{movementVersion}:{legacy:missing('unsupported','无移动版本声明，限静态记录')}),
    direction:'asSaved',cupLink:missing('unknown','单场未声明所属赛事方向'),flags,players,counts,seed,slopes,tick,result,units:units.length,mounts:mounts.length,events:f.events.length,
    beats:f.decisions.length,columns:groups.columns.length,arrows:arrows.length,warnings:log.warnings}
  const sides=[0,1].map(t=>resources(t,units,mounts,log.timeline))
  const rosterRows=units.map(({id,idx,j,k,team,mount,hp,dead})=>({
    id,idx,j,k,role:roles[k],team,mount:mount??na,hp,dead,savedTick:tick,ref:'/units/'+id
  }))
  const snapshots=mounts.map(m=>gesture(m,units))
  const saved={phase:tick?'X':'initial',tick,units,mounts,arrows,memory,...(tactical?{tactics:f.tactics}:{}),...(advanced?{tables:f.tables}:{}),...(feedback?{credit:f.credit}:{}),firstZero:log.firstZero}
  return {kind:'match',info,read(view,q){
    for(const k of ['unit','attacker','victim']) if(q[k]!==undefined) check(int(q[k],units.length-1),k,'人员编号越界')
    if(view==='summary') return {level:'L1',sides}
    if(view==='team'){
      check(int(q.team,1),'team','请指定 --team 0 或 1')
      return {level:'L1',side:sides[q.team],roster:rosterRows.filter(u=>u.team===q.team)}
    }
    const range=windowFor(q,info)
    if(view==='events'){
      const selected=log.find(q).filter(e=>(q.team===undefined||e.team===q.team||e.otherTeam===q.team)&&
        (q.unit===undefined||e.actor===q.unit||e.designated===q.unit||e.victim===q.unit))
      return {level:'L3',coverage:coverage(range,selected.length),events:selected,
        hits:range.observed?damageTotal(selected):range.beyondSave}
    }
    if(view==='unit'){
      const id=q.unit,u=units[id]
      check(int(id,units.length-1)&&eq(q.team,u.team),'unit','请提供与阵营对应的 --unit 全局编号')
      const list=range.observed?log.people[id].filter(e=>inRange(e.tick,range.observed)):[]
      const assignments=range.observed?groups.members[id].filter(x=>inRange(x.tick,range.observed)):[]
      const m=mounts[u.mount]
      const {hp,dead,savedTick,...identity}=rosterRows[id]
      const firstZero={person:log.firstZero.person[id],mount:m?log.firstZero.mount[m.id]:na}
      return {level:'L3',coverage:coverage(range,list.length,assignments.length),identity,
        saved:{tick,phase:saved.phase,unit:u,mount:m??na,firstZero},historicalState:unseen,
        context:background(range,u,groups.members[id],log.people[id]),
        exitEvidence:!m?na:range.observed&&m.exit&&inRange(m.exit,range.observed)?snapshots[m.id]:range.beyondSave??absent,
        assignments,events:list,
        dealt:range.observed?damageTotal(list.filter(e=>e.actor===id)):range.beyondSave,
        received:range.observed?damageTotal(list.filter(e=>e.victim===id)):range.beyondSave}
    }
    if(view==='group'){
      const columns=groups.find(q).filter(g=>q.unit===undefined||g.members.includes(q.unit))
      const links=new Set(columns.map(c=>c.instance))
      return {level:'L2',coverage:coverage(range,columns.length),columns,
        rules:groups.byRule(q).filter(r=>r.columns.some(c=>links.has(c)))}
    }
    check(view==='export','view','不适用于单场的查询')
    return {level:'L1–L4',sides,roster:rosterRows,saved,snapshots,events:log.timeline,
      columns:groups.columns,rules:groups.rules,assignments:groups.members}
  }}
}
