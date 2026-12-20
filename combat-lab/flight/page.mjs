// Every change is made in the new private package after checking the
// complete R5 hash. The old two-tape viewer stays runnable at its own port.
export function page(f,s,edit){
  const sub=(a,b)=>{s=edit(s,a,b)}
  const section=(a,b,text)=>{
    const i=s.indexOf(a),j=s.indexOf(b,i+1)
    if(i<0||j<=i)throw Error('section '+a)
    sub(s.slice(i,j),text)
  }
  if(f==='combat-lab/trial/index.html'){
    s=s.replaceAll('步战实验场','弓骑实验场')
    sub('第五轮　／　武器与空间','第六轮　／　箭路与骑战')
    sub('checked>建议握点','checked>步兵握点')
    sub('判定线来自简化扫掠。短握、长刺收枪、主动抬盾使用试验位置，模型仍播放已有动作。','箭路与武器线为试验判定。短握、拒马前送及骑剑校向沿用原动画。马伤与人伤分开统计。')
    section('<h2>同一开局','</dialog>',[
      '<h2>同一开局，两组规则</h2>',
      '<p>F 延续第五轮步兵近战，G 在此基础上加入箭路、骑射角、骑枪和拒马、主动近战。A 为原始对照。左右各自从头运行，血量、移动和后续目标可以不同。</p>',
      '<h3>怎样看接触</h3><p>金线表示箭路或有效武器段，灰线为枪杆，青色为盾。红点是首次接触。点交手记录回到接触时间，生命在整步末更新。场景中的马后数字是骑手编号，后接坐骑剩余生命。</p>',
      '<p>友军挡箭不扣血，前敌可截箭。箭路虚线只表示回放中的后续路径。有人在途中倒下时，接触帧后的人马姿态可能已变化。</p>',
      '<h3>切换试验</h3><p>拒马原持枪位置用于检查前送量。不提前定瞄与取消骑射限制分别对照提前量和马背转向。骑乘近战不校向保留未加上身修正的轨迹。弓骑借用枪骑剑路可检查同名动作的姿态差异。</p>',
      '<p>拖动转镜头、滚轮缩放、空格播放或暂停、方向键微调 1/16 步，Shift 加方向键走一整步。导出包含两组输入与结果，只供实验复核。</p>'
    ].join(''))
  }
  if(f!=='combat-lab/trial/view.js')return s
  sub("import {titles} from '../fit/options.js'", "import {titles} from '../flight/options.js'\nimport {display,head,entry,verb as labelOf,duplicate} from '../flight/readout.js'")
  section('const examples=','const modes=',[
    'const examples=[',
    "  ['screen','友军挡箭','F','G'],['cover','前敌截箭','F','G'],['rideRear','骑射角度','freeSeat','G'],",
    "  ['charge','夹枪冲锋','F','G'],['checked','枪阵迎击','wait','G'],['pell','主动出枪','rawAim','G'],",
    "  ['riderBlade','弓骑换剑','borrow','G'],['unseat','人马分伤','F','G'],['battle','五兵混战','F','G']",
    ']',''
  ].join('\n'))
  sub('    const {tick,hit,code}=n','    if(n.field){a.push(entry(n,r,actor));continue}\n    const {tick,hit,code}=n')
  sub("if(e.kind==='end'||r.notes.some","if(e.kind==='end'||duplicate(r,e)||r.notes.some")
  section("    const verb=e.kind","    a.push({...e,text:verb","    const verb=labelOf(e)\n")
  sub("text:verb+(e.damage?'　−'+e.damage:'')","text:verb+(e.horse?'　马−'+e.horse:e.damage?'　−'+e.damage:'')")
  sub("function load(k,l='V',r='F'","function load(k,l='F',r='G'")
  sub("key=Object.hasOwn(trials,k)?k:'short'","key=Object.hasOwn(trials,k)?k:'screen'")
  sub("['生命',delta.hp]","['人伤',delta.hp],['马伤',delta.horse]")
  sub('  const choices=new Map()',[
    '  const choices=new Map()',
    '  const chosen=head(panels[1].r)',
    "  if(chosen)choices.set(chosen.id+'-'+chosen.target,actor(chosen.id)+' → '+actor(chosen.target))",
    '  if(!chosen){const a=roster.find(u=>u.team===0),b=roster.find(u=>u.team===1)',
    "    if(!panels.some(p=>p.all.some(n=>roster[n.target])))choices.set(a.id+'-'+b.id,actor(a.id)+' → '+actor(b.id))}"
  ].join('\n'))
  sub('  focus=row?.when??Math.max(0,delta.hp)',[
    '  const desired=head(panels[1].r)',
    '  focus=desired&&desired.id===id&&desired.target===target?(desired.hit?.t??desired.tick):row?.when??Math.max(0,delta.hp)',
  ].join('\n'))
  sub("['tail','offset'","['sabre','riderBlade','squeeze','horseSword','opposed','tail','offset'")
  sub("  const row=p.rows.findLast", "  display(p,b,now,id,target,el('proxy').checked)\n  const row=p.rows.findLast")
  sub('LAB 05','LAB 06')
  sub("['V','F','A',...Object.keys(titles).filter(k=>k!=='F')]","['F','G','A','V',...Object.keys(titles).filter(k=>k!=='G')]")
  sub('trajectory:manifest.trajectory,key,','trajectory:manifest.trajectory,bake:manifest.bake,key,')
  return s
}
