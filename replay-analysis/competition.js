import {check,int,array,unique,obj,identities,outcome,indexed,eq,missing} from './facts.js'

const stamp = v=>typeof v==='string' && /^[a-f0-9]{64}$/.test(v)
export async function competition(file, key) {
  const {spec:s,players,table,rows}=file
  // Keep this reader independent of the executable engine (see guard.mjs).
  const feedback=s?.format==='gale-cup/11' && s.rules==='gale-m4/4' && s.api==='gale-plan/11'
  const expanded=feedback || s?.format==='gale-cup/10' && s.rules==='gale-m4/4' && s.api==='gale-plan/10'
  const coordinated=expanded || s?.format==='gale-cup/9' && s.rules==='gale-m4/4' && s.api==='gale-plan/9'
  const advanced=coordinated || s?.format==='gale-cup/8' && s.rules==='gale-m4/4' && s.api==='gale-plan/8'
  const tactical=advanced || s?.format==='gale-cup/7' && s.rules==='gale-m4/4' && s.api==='gale-plan/7'
  const extended=tactical || s?.format==='gale-cup/6' && s.rules==='gale-m4/4' && s.api==='gale-plan/6'
  const current=s?.format==='gale-cup/5' && s.rules==='gale-m4/4'
  const historical=s?.format==='gale-cup/4' && s.rules==='gale-m4/3'
  check(extended||((current||historical)&&s.api==='gale-plan/5'),'/spec','赛事版本不支持')
  const {format,api,rules,fields,seeds,slopes}=s
  check(array(fields) && fields.length && unique(fields) &&
    fields.every(x=>['standard','mounted','infantry','mixed','bows','line'].includes(x)),'/spec/fields')
  check(array(seeds)&&seeds.length&&seeds.length<=64&&unique(seeds)&&seeds.every(v=>int(v,4294967295)),'/spec/seeds')
  check(typeof slopes==='boolean','/spec/slopes')
  const people=await identities(s.entries,'/spec/entries',expanded?2048:advanced?512:extended?128:32,tactical,advanced,coordinated,expanded,feedback)
  const n=people.length
  check(n>=2 && n<=16 && unique(people.map(x=>x.id)) &&
    unique(people.map(x=>x.name.trim().normalize())) && array(players,n),'/players')
  check(array(table,n),'/table')
  const totals=people.map(({id,name,i})=>{
    const p=players[i]
    check(p?.id===id && p.name===name && int(p.cost) && int(p.budget) && p.cost<=p.budget,'/players/'+i)
    return {i,id,name,win:0,draw:0,loss:0,points:0,damage:0,shots:0,hits:0,charges:0}
  })
  check(array(rows,n*(n-1)/2*fields.length*seeds.length)&&rows.length<=2048,'/rows')
  const index=[]
  for (let i=0;i<n;i++) for (let j=i+1;j<n;j++) for(const field of fields) for(const seed of seeds) {
    const row=index.length, ref='/rows/'+row, r=rows[row]
    check(r?.i===i && r.j===j && r.field===field && r.seed===seed,ref,'参赛者或赛程顺序不符')
    outcome(r,ref)
    check(array(r.hashes,2)&&r.hashes.every(h=>stamp(h?.state)&&stamp(h.events)),ref+'/hashes')
    check(array(r.sides,2),ref+'/sides')
    for (const [side,id] of [i,j].entries()) {
      const t=totals[id], d=r.sides[side], path=ref+'/sides/'+side
      check(obj(d)&&int(d.alive,50)&&int(d.lord)&&array(d.byRole,6)&&array(d.sources,6),path)
      for (const k of ['damage','charges','shots','hits']) {
        check(int(d[k]),path+'/'+k)
        t[k]+=d[k]
      }
      check(d.byRole.every(x=>int(x))&&d.byRole.reduce((a,b)=>a+b,0)===d.damage,path+'/byRole')
      check(d.sources.every(x=>int(x)) && (d.lord===0)===(r.reason==='both'||
        (r.reason==='commander'&&side!==r.winner)),path+'/lord','主帅摘要或伤害来源矛盾')
      const result=r.winner<0?'draw':r.winner===side?'win':'loss'
      t[result]++
      t.points+={win:3,draw:1,loss:0}[result]
    }
    const groupId=key+'/row/'+row
    const directions=r.hashes.map(({state,events},d)=>({
      id:groupId+'/'+d,players:d?[j,i]:[i,j],state,events,
      summary:d?missing('notCollected','反向仅有校验戳'):ref+'/sides'
    }))
    index.push({ref,row,groupId,field,seed,slopes,i,j,plans:[people[i].id,people[j].id],
      tick:r.tick,reason:r.reason,winner:r.winner,winnerPlayer:r.winner<0?-1:[i,j][r.winner],
      sides:r.sides,directions,verification:'static-only'})
  }
  const ranking=totals.slice().sort((a,b)=>b.points-a.points)
  ranking.forEach((t,k)=>{
    t.rank=k && ranking[k-1].points===t.points?ranking[k-1].rank:k+1
    for (const [field,value] of Object.entries(t))
      check(table[k]?.[field]===value,'/table/'+k+'/'+field,'积分、身份或汇总不一致')
  })
  const find=indexed(index,['row','groupId','seed','field','reason','ref'])
  const directions=new Map()
  for (const row of index) for (const d of row.directions) directions.set(d.id,row)
  const info={format,api,rules,fields,seeds,slopes,batch:key,players:people.map((p,i)=>({...p,cost:players[i].cost,budget:players[i].budget})),
    pairs:rows.length,stamps:'readable-only',checks:'赛程/人员内容ID/3-1-0/名次/伤害与射击冲击总数，未复核全部细项'}
  return {kind:'cup',info,read(view,q){
    check(view==='tournament','view','赛事只有静态索引，不能自动提取单场')
    for (const k of ['player','opponent']) if(q[k]!==undefined) check(int(q[k],n-1),k)
    const matches=find(q).filter(r=>{
      if(q.directionId!==undefined&&directions.get(q.directionId)!==r) return false
      const side=q.player===undefined?(q.team??0):[r.i,r.j].indexOf(q.player)
      if(side<0||!eq(q.team,side)||!eq(q.opponent,side?r.i:r.j)) return false
      return eq(q.outcome,r.winner<0?'draw':r.winner===side?'win':'loss')
    })
    return {level:'L0',standingsAll:ranking,matched:matches.length,matches}
  }}
}
