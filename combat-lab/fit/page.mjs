// Extend the sealed two-tape viewer. Every replacement is checked against
// R4 before it is applied, and the generated files live only in .work.
export function page(name,s,edit){
  const replace=(a,b)=>{s=edit(s,a,b)}
  if(name==='browser.mjs'){
    s=s.replaceAll("match('trading','A','V')","match('short','V','F')")
    replace("await shot('trading')","await shot('short')")
    replace(')).t,6)',')).t,10)')
    const block=s.slice(s.indexOf("  await page.selectOption('section:first-child select','slow')"),s.indexOf("    await page.click('[data-key="))
    replace(block,[
      "  await page.click('#edgeLab')",
      "  for(const [i,k] of ['正刃','反刃','侧拍','直刺'].entries()){",
      "    await page.locator('#types button').nth(i).click()",
      "    const detail=await page.innerText('#details')",
      "    assert(detail.includes(k)&&detail.endsWith(i===2?'0.50':'1.00'))",
      "    if(i===1)await shot('bevel')",
      "  }",
      "  await page.keyboard.press('Escape')",
      "  await page.uncheck('#proposal')",
      "  await page.check('#proposal')",
      "  await page.click('#contact')",
      "  for(const [key,l,r] of [['tail','noTail','F'],['offset','withoutSpace','F'],['shieldTip','V','F'],",
      "    ['trading','V','F'],['twoSides','withoutSpace','F'],['ranks','early','F'],['lines','withoutSpace','F']]){",
      ""
    ].join('\n'))
    replace("if(key==='crossPike')","if(key==='tail')")
    replace("  await page.selectOption('section:last-child select','V')","  await page.selectOption('section:last-child select','F')")
    replace("await match('lines','A','V')","await match('lines','A','F')")
    replace("await match(key,'A','V')","await match(key,'A','F')")
    replace("'early','front','lines'","'early','front','lineFight','tight','stagger','interval','lines'")
  }
  if(name==='server.mjs'){
    replace('??5192','??5194')
    replace('  const manifest=',"  for(const name of ['shape','actions','lanes','edge','bevels','layouts','options','probes','review'])put('combat-lab/fit/'+name+'.js')\n  put('combat-lab/fit/fit.css')\n  const manifest=")
  }
  if(name==='index.html'){
    replace('第四轮　／　规则试验','第五轮　／　武器与空间')
    replace('</head>','<link rel="stylesheet" href="/combat-lab/fit/fit.css"></head>')
    replace('<button id="guide">','<button id="edgeLab">刃向标定</button><button id="guide">')
    replace('<div class="readout"></div>','<div class="readout"></div><div class="detail"></div>')
    replace('模型轨迹</label>','模型轨迹</label><label><input id="proposal" type="checkbox" checked>建议握点</label>')
    replace('<h3>从现行到组合</h3>',[
      '<h3>第五轮的新增选项</h3>',
      '<p>V 复现第四轮组合，F 是第五轮候选。长枪保持枪长和两手间距，计算枪尾空间。原本长握的枪可以在终点前七步根据接近速度再缩短一次。绿色圆点为建议握点，紫色虚线表示前手需要移动的距离。画面中的手和枪仍是原动作。</p>',
      '<p>F 用持盾姿态判定盾面，够不到身体的触盾只消耗动作。出招前比较候选路线，真正结算时继续测试全部阻挡物。直剑接触按刃面与相对速度复核。右上方可单独查看四种刃向标定样本。</p>',
      '<h3>第四轮及现行对照</h3>'
    ].join(''))
    replace('上方场景按钮会配好只改变一个条件的对照','上方按钮提供推荐对照')
    replace('其他选项从 V 单独改动一项。','')
    replace('<div id="load">','<dialog id="edgeDialog"><form method="dialog"><button>关闭</button></form><h2>双刃直剑 · 接触标定</h2><p>在同一段 03 动作的不同位置放置半径 6 厘米的固定测量球。显示首次接触，不对人物造成伤害。</p><div id="types" class="row"></div><canvas id="edgeCanvas" width="1280" height="540"></canvas><div id="details"></div><p>金色为剑身，青色为横截面正向，紫色为反向。白色箭头为接触材料点的运动方向。下图是局部坐标投影，正反含义按几何标记，尚无握法确认。</p></dialog><div id="load">')
  }
  if(name!=='view.js')return s
  replace("const panels=[]","labels.V='第四轮组合'\nconst panels=[]")
  replace("import {frame} from './sweep.js'","import {frame} from '../fit/shape.js'\nimport {setupReview,inspect,annotate} from '../fit/review.js'\nimport {titles} from '../fit/options.js'")
  const old=s.slice(s.indexOf('const examples='),s.indexOf('const modes='))
  replace(old,[
    'const examples=[',
    "  ['short','短握校准','V','F'],['tail','枪尾阻挡','noTail','F'],['offset','错列让枪','withoutSpace','F'],",
    "  ['shieldTip','只碰盾面','V','F'],['trading','出剑露身','V','F'],['twoSides','盾击受限','withoutSpace','F'],",
    "  ['ranks','起步接枪','early','F'],['lines','密集双排','withoutSpace','F']",
    ']',''
  ].join('\n'))
  replace('const reasons={',"const reasons={measure:'准备期缩握',bind:'仅接盾 · 免伤',")
  replace("const text=modes[n.mode]+' '+desc+extra","const text=modes[n.mode]+' '+desc+extra+(n.grip!=null?'　移握 '+n.grip.toFixed(2)+' m':'')+(n.index>0?'　已择路':'')+(n.hit?.behindHand?'　枪尾':'')")
  replace("main:!['start','lock'].includes(code)","main:!['start','lock','measure'].includes(code)")
  replace("!['start','lock'].includes(n.code)","!['start','lock','measure'].includes(n.code)")
  replace("function load(k,l='A',r='V'","function load(k,l='V',r='F'")
  replace("key=Object.hasOwn(trials,k)?k:'trading'","key=Object.hasOwn(trials,k)?k:'short'")
  replace("['shaft','through'","['tail','offset','twoSides','shaft','through'")
  replace("  c.restore()","  annotate({p,b,u,f,now,spot,line,proposal:el('proposal').checked})\n  c.restore()")
  replace("  const {b}=p.scene.draw(","  const {b,one,two}=p.scene.draw(")
  replace("  if(el('proxy').checked&&opts.sweep)","  p.one=one;p.two=two\n  inspect(p,b,id,target,now)\n  if(el('proxy').checked&&opts.sweep)")
  replace("  enter('version','LAB 04","  setupReview()\n  enter('version','LAB 05")
  replace("for(const [k,name] of Object.entries(labels))select.add(new Option((k.length===1?k+'　':'V 改　')+name,k))",
    "for(const k of ['V','F','A',...Object.keys(titles).filter(k=>k!=='F')])select.add(new Option((k.length===1?k+'　':'')+labels[k],k))")
  replace("note:find('.readout')","note:find('.readout'),detail:find('.detail')")
  replace("el('proxy').onchange=","el('proposal').onchange=el('proxy').onchange=")
  replace("if(el('help').open||","if(el('edgeDialog').open||el('help').open||")
  replace("  el('guide').onclick=", "  el('edgeLab').addEventListener('click',()=>play(false))\n  el('guide').onclick=")
  return s
}
