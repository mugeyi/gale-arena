import assert from 'node:assert/strict'
export function page(file,s){
  function sub(a,b){
    assert.equal(s.split(a).length,2,a)
    s=s.replace(a,()=>b)
  }
  if(file.endsWith('index.html')){
    s=s.replaceAll('弓骑实验场','合战实验场')
    sub('第六轮　／　箭路与骑战','第七轮　／　五兵种协同')
    sub('</title>','</title>\n<link rel="stylesheet" href="/combat-lab/balance/board.css">')
    sub('<div class="heading"><h2>交手记录',`<div class="heading" id="statsTitle">
<div class="row"><h2>战斗收支</h2><span>人员生命　红方实线 · 蓝方虚线　点曲线定位</span></div>
<div class="row"><label><input type="checkbox" id="liveStats"> 只算到当前步</label><select id="faction" aria-label="统计队伍">
<option value="0">双方合计</option><option value="1">红方</option><option value="2">蓝方</option></select></div></div>
<div class="split" id="boards"></div>
<div class="heading"><h2>交手记录`)
    sub('F 延续第五轮步兵近战，G 在此基础上加入箭路、骑射角、骑枪和拒马、主动近战。A 为原始对照。',
      'G 为第六轮。H 试验射界、抛射、瞄准校正、分配齐射、受击打断与受阻恢复。A 和 F 分别为原始与第五轮对照。')
    sub('<h3>切换试验</h3>',`<h3>怎样看收支</h3><p>默认统计场景全程。右侧可选红蓝或只计当前步。箭伤和冲锋伤害合计人马实际损血，过量由同一步致死伤害扣除剩余生命得出。齐射峰值是同一 10 步区间内射向同一人的最多箭数。图下方四个时间点始终对应整段试验，首伤含人和马，损血四分之一只含人员。</p><h3>切换试验</h3>`)
  }else{
    s="import {initBoard,decision,choose} from '../balance/board.js'\nimport {names as studyNames} from '../balance/options.js'\n"+s
    sub(s.slice(s.indexOf('const examples='),s.indexOf('const modes=')),`const examples=[
  ['loftLine','抛射越阵','G','H'],['battle','阵前射界','G','H'],['lowVolley','齐射分配','pile','H'],
  ['drawHit','受击撤射','steady','H'],['lateHeavy','锁向保护','brittle','H'],['shiftRow','枪盾错列','G','H'],
  ['lineCav','冲锋收益','lightRide','H'],['braceCav','拒马','G','H'],['allFive','五兵合战','G','H']
]
`)
    sub('    if(n.field){a.push','    if(n.balance){a.push(decision(n,actor));continue}\n    if(n.field){a.push')
    s=s.replaceAll('head(panels[1].r)','choose(panels[1].r,head)')
    sub("function load(k,l='F',r='G'", "function load(k,l='G',r='H'")
    sub("trials,k)?k:'screen'", "trials,k)?k:'loftLine'")
    sub("    p.scene.load(p.r)","    p.scene.load(p.r)\n    p.scoreStart()")
    sub('  p.hp.innerHTML=vital(hp)','  p.scoreShow(now)\n  p.hp.innerHTML=vital(hp)')
    sub('  const judged=r.notes.find(n=>n.start===s?.start','  const judged=s&&r.notes.find(n=>!n.balance&&n.start===s.start')
    sub('    t,focus:[id,target],delta}', '    t,focus:[id,target],delta,scores:panels.map(p=>p.totals)}')
    sub('LAB 06','LAB 07')
    sub("['F','G','A','V',...Object.keys(titles)", "['G','H','A','F','V',...Object.keys(studyNames).filter(k=>k!=='H'),...Object.keys(titles)")
    sub('for(const item of Object.values(trials)){',"for(const item of Object.values(trials).sort((a,b)=>Number(b.group==='第七轮专项')-Number(a.group==='第七轮专项'))){")
    sub('  const open=()=>load',`  panels.forEach((p,i)=>initBoard(p,i,jump))
  el('faction').onchange=el('liveStats').onchange=()=>{dirty=true}
  const open=()=>load`)
    sub('r.target!=null&&r.id!==id','r.target!=null&&(r.id!==id||r.target!==target)')
  }
  return s
}
