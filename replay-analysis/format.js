const json=x=>JSON.stringify(x)
const line=e=>'- '+e.ref+' · '+(e.unknown?'未知事件':e.phase)+' · '+clean(json(e.raw))+(e.damage?' · '+e.damage.channel+' 实损 '+e.damage.loss+'，过量 '+e.damage.over:'')
const verdict=x=>!x?'中途保存':(x.winner<0?'平局':x.winner===0?'左胜':'右胜')+' · '+x.reason+' · '+x.tick+' 步'
const clean=x=>String(x).replace(/[<>&\r\n`]/g,' ')

export function markdown(r) {
  const i=r.info
  const out=['# 将弈 · '+r.view+' · '+r.level,'',r.analyzer+' · 内部研究 · 仅静态检查，未复算，生成环境未核实',
    '',r.disclosure.scope,'','原件 '+r.source.sha256+' · '+r.source.bytes+' 字节',
    '','筛选 '+clean(json(r.filters)),'']
  if(r.kind==='cup'){
    out.push(i.format+' · '+i.api+' · '+i.rules+' · '+i.pairs+' 计分组，反向只有校验戳',
      '','参赛者 '+i.players.map(p=>p.i+' '+clean(p.name)).join(' / '))
    for(const p of r.standingsAll??[]) out.push('- 全表 '+clean(p.name)+' '+p.points+' 分，胜平负 '+[p.win,p.draw,p.loss].join('/'))
    for(const m of r.matches??[]) out.push('- '+m.ref+' · '+m.i+' vs '+m.j+' · '+m.field+' · 种子 '+m.seed+' · '+verdict(m)+
      ' · 原向人伤 '+m.sides.map(s=>s.damage).join('/'))
  } else {
    out.push('v'+i.version+' · 移动 '+(i.movementVersion??'未声明')+' · 种子 '+i.seed+' · 保存 '+i.tick+' · '+verdict(i.result),
      '',i.players.map(p=>clean(p.name)).join(' vs ')+' · '+i.beats+' 拍 · '+i.events+' 事件')
    for(const w of i.warnings) out.push('- '+w.ref+' '+w.issue)
    for(const s of r.sides??(r.side?[r.side]:[])) {
      out.push('','## 队 '+s.team+' · 主帅 '+s.lord.id,'','人员首伤 '+json(s.lord.firstPerson)+' · 坐骑首伤 '+json(s.lord.firstHorse),
        '','主帅节点 '+json(s.lord),'','普通兵剩余 '+s.ordinary.at(-1).alive+' · 首次清零 '+json(s.firstZero),
        '','造成实损 人 '+s.dealt.person.loss+' / 马 '+s.dealt.mount.loss)
    }
    if(r.identity) out.push('','## 成员 '+json(r.identity),'','离鞍 '+json(r.exitEvidence),'',
      '保存步命令（不代表历史） '+json(r.saved.unit.cmd),'','窗口造成 '+json(r.dealt)+' · 承受 '+json(r.received))
    if(r.view==='team') for(const u of r.roster) out.push('- '+u.ref+' '+u.role+' 队内 '+u.idx+' 生命 '+u.hp)
    if(r.columns) out.push('','## G 编组反馈','', '反馈取新组与执行前姿态。目标为均值，不证明个人到位或成阵。','')
    for(const c of r.columns??[]){
      const g=c.direct
      out.push('- '+c.ref+' · t='+c.tick+' → '+c.firstPossible+' · 队 '+c.team+' 规则 '+c.rule+' 列 '+c.column+
        ' · '+c.mode+' ['+g.ids.join(',')+'] · 目标均值 ('+g.x+', '+g.z+') · '+g.status+' · 凝聚 '+g.cohesion+
        ' 宽 '+g.width+' 到位/接战/受阻 '+[g.arrived,g.engaged,g.blocked].join('/')+' · '+json(c.change))
    }
    if(r.view==='unit') for(const a of r.assignments)
      out.push('- '+a.ref+' · t='+a.tick+' '+a.change+' '+(a.mode??a.state)+' '+(a.column??''))
    if(r.events) out.push('','## 事件（原序）','',...r.events.map(line))
  }
  if(r.coverage?.quality==='none') out.push('',r.coverage.reason)
  if(r.coverage?.beyondSave) out.push('',r.coverage.beyondSave.reason+' · '+r.coverage.beyondSave.quality)
  if(r.views) out.push('','支持 '+r.views.join(' / '))
  return out.join('\n')+'\n'
}
