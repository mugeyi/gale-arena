export const version = 'replay-static/1.6'
export const roles = ['guard','pike','bow','lance','rider','lord']
export const missing = (quality, reason) => ({ quality, reason })
export const na = missing('notApplicable', '无对应对象或分母')
export const absent = missing('none', '记录覆盖区间无此事件')
export const unseen = missing('notCollected', 'S3/S4 未采集')
export const unknown = missing('unknown', '原件不足以确定')
export const disclosure = {
  access: 'internal-review', blindSafe: false, plansIncluded: false,
  scope: '双方身份与行为可能泄露对手信息。禁止用于盲测披露或回流比赛。'
}
export const facts = {
  sources: { S0:'赛事', S1:'单场', S2:'静态派生', S3:'未实现重建', S4:'未实施观察', S5:'不可确定' },
  phases: { P:'决策前', D:'程序分配', G:'新组及旧姿态反馈', I:'个人落令', R:'准备', M:'执行', K:'位移与释放', X:'结算及步末' },
  quality: { observed:'完整覆盖且有记录', partial:'统计仅对应 observed 区间',
    zero:'已观察零，数值 0 原样保留', none:'覆盖区间无匹配记录', notApplicable:'不适用',
    notTriggered:'有证据未触发', ineligible:'明确无资格', notCollected:'未采集',
    unsupported:'历史不支持', exited:'已退出', unknown:'无法确定', failed:'核验失败' },
  precision: '原件保留 JSON 数值精度。派生数为双精度。步 20 Hz，距离米，角度弧度，伤害生命点。',
  address: 'source.sha256 下 JSON Pointer。team 0/1，成员 id 全局，idx 队内，j 兵种内。指针和所有编号从零开始。',
  time: '窗口两端均含。G 用 t，首次可能执行 t+1。事件用实际步。保存态只代表保存步。窗口统计仅覆盖 coverage.observed，context 不计数。时间窗不重置相邻拍关系或生命。',
  S0: 'spec/players/table、rows[i] 的原向赛果与 sides、hashes 两方向。反向不复制摘要。',
  S1: '名册、存档态、decisions[t拍].groups 原列及 events 原序。raw 和 direct 为原字段。',
  S2: {
    lineage:'相邻 G 按活人交集连边。survival=旧列生还/旧人数，retention=同列留任/旧列生还，fresh=新增/当前人数',
    center:'当前与前拍同号列 cx,cz 差，含换人影响。width 为 z 跨度，非逐人几何',
    damage:'按事件顺序逐实体截断。loss=min(raw,剩余生命)，over=raw-loss。proportional 按同步同实体原伤份额分配实际总损失，仅供研究',
    firstZero:'保存前缀内首次归零步及账面耗尽引用。按人员或坐骑编号索引，不判定同步致死归属。',
    life:'步兵初始生命依 v10 sim.js stats [110,86,67]，骑手及马依 capacity。普通兵按 death 扣减，剩余秒=(2400-tick)/20',
    gesture:'离鞍时保存的预定动作，候选起手=animEnd-pre+1，不证明释放或命中',
    plan:'内容 ID=SHA256(JSON 递归键排序 [program或空数组,rules,有unitProgram时追加该数组,有planner时追加该对象])。不代表作者原始文件哈希'
  },
  unavailable:{ individualHistory:unseen, executor:unseen, geometry:unseen, intent:unknown, causalBenefit:unknown },
}
export class EvidenceError extends Error {
  constructor(path, issue) {
    super(path+' '+issue)
    this.detail = { quality:'failed', access:'internal-review', path, issue, resimulated:false }
  }
}
export function check(ok, path, issue='缺少必要字段、值域错误或关联矛盾') {
  if (!ok) throw new EvidenceError(path,issue)
}
export const obj = x => x !== null && typeof x==='object' && !Array.isArray(x)
export const int = (v, max=Number.MAX_SAFE_INTEGER) => Number.isInteger(v) && v>=0 && v<=max
export const array = (v,n) => Array.isArray(v) && (n===undefined || v.length===n)
export const numeric = Number.isFinite
export const unique = xs => new Set(xs).size===xs.length
export const ratio = (n,d) => d ? { n,d,value:n/d } : { n,d,...na }
export const inRange = (tick,q) => tick >= (q.from??0) && tick <= (q.to??2400)
export const eq = (filter,value) => filter===undefined || filter===value

export async function sha(bytes) {
  const hash = await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')
}
function ordered(value) {
  if (array(value)) return value.map(ordered)
  if (!obj(value)) return value
  return Object.fromEntries(Object.keys(value).sort().map(k=>[k,ordered(value[k])]))
}
export async function identities(plans,path,maxRules=32,tactical=false,advanced=false,coordinated=false,expanded=false,feedback=false) {
  check(array(plans),path)
  return Promise.all(plans.map(async(p,i)=>{
    const ref=path+'/'+i
    check(obj(p) && typeof p.name==='string' && array(p.rules) && p.rules.length>0 &&
      p.rules.length<=maxRules && p.rules.every(obj) && (p.program===undefined || array(p.program)),ref)
    check(!Object.hasOwn(p,'unitProgram') || (tactical && array(p.unitProgram) && p.unitProgram.length>0 && p.unitProgram.length<=(p.planner?256:64)),ref+'/unitProgram')
    check(!Object.hasOwn(p,'planner')||(advanced&&obj(p.planner)),ref+'/planner')
    if(p.planner && Object.hasOwn(p.planner,'feedback'))
      check(feedback && p.planner.feedback===true,ref+'/planner/feedback')
    if(p.planner && Object.hasOwn(p.planner,'capacity'))
      check(expanded && p.planner.capacity==='expanded',ref+'/planner/capacity')
    else if(p.planner) check(p.rules.length<=512,ref+'/rules')
    if(p.planner && Object.hasOwn(p.planner,'coordination')) {
      const names=p.planner.coordination
      check(coordinated && array(names) && unique(names) &&
        names.every(n=>typeof n==='string' && array(p.planner.tables) &&
          p.planner.tables.some(t=>array(t,2)&&t[0]===n&&t[1]===50)),ref+'/planner/coordination')
    }
    if(!p.planner) check(p.rules.length<=128,ref+'/rules')
    const bytes=new TextEncoder().encode(JSON.stringify(ordered([p.program??[],p.rules,...(p.unitProgram?[p.unitProgram]:[]),...(p.planner?[p.planner]:[])])))
    return {i,ref,name:p.name,id:await sha(bytes),authorFile:unknown}
  }))
}

export function outcome(r,path) {
  check(obj(r) && int(r.tick,2400) && r.tick>0,path+'/tick')
  check(['commander','both','timeout'].includes(r.reason) &&
    (r.reason==='commander'?int(r.winner,1):r.winner===-1) &&
    (r.reason!=='timeout'||r.tick===2400),path+'/reason','终局字段矛盾')
}
export function indexed(rows, fields) {
  const by = new Map()
  for (const field of fields) {
    const buckets=new Map()
    for (const row of rows) {
      const key=row[field]
      if (!buckets.has(key)) buckets.set(key,[])
      buckets.get(key).push(row)
    }
    by.set(field,buckets)
  }
  return q=>{
    let pool=rows
    const keys=fields.filter(k=>q[k]!==undefined)
    for (const k of keys) {
      const candidates=by.get(k).get(q[k])??[]
      if (candidates.length<pool.length) pool=candidates
    }
    return pool.filter(r=>keys.every(k=>q[k]===r[k]) && inRange(r.tick,q))
  }
}
