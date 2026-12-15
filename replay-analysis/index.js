import {check,sha,disclosure,version,facts,unknown,missing,obj,int,EvidenceError} from './facts.js'
import {competition} from './competition.js'
import {single} from './single.js'

const windowKeys=['from','to']
const options={
  inspect:[],summary:[],team:['team'],export:[],
  tournament:['player','opponent','seed','row','groupId','directionId','reason','outcome','field','team','ref',...windowKeys],
  events:['index','attacker','victim','type','team','unit','tick','ref',...windowKeys],
  group:['team','column','rule','unit','tick','ref',...windowKeys],
  unit:['unit','team',...windowKeys]
}
const strings=['type','groupId','directionId','reason','field','outcome','ref','fileId']
function filters(view,input,source) {
  check(Object.hasOwn(options,view),'view','未知查询')
  const q={}
  for(const k of Object.keys(input).sort()){
    check(k==='fileId'||options[view].includes(k),'filters','该视图不支持此筛选条件')
    const v=input[k]
    if(strings.includes(k)) check(typeof v==='string' && !!v,k)
    else check(int(v,({team:1,column:63,rule:31,tick:2400,from:2400,to:2400})[k]),k)
    q[k]=v
  }
  if(q.fileId) check(q.fileId===source.sha256,'fileId','原件 SHA-256 不匹配')
  check((q.from??0)<=(q.to??2400),'from','时间区间反向')
  if(q.reason) check(['both','timeout','commander'].includes(q.reason),'reason')
  if(q.outcome) check(['win','draw','loss'].includes(q.outcome),'outcome')
  return q
}

// Keep one private parsed copy. Neither the input nor earlier results are exposed by reference.
export async function openBytes(bytes) {
  check(bytes instanceof Uint8Array,'input','需传入 UTF-8 字节')
  const copy=new Uint8Array(bytes)
  let file
  try {file=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(copy))}
  catch(e){
    const place=/position (\d+)/.exec(e.message)?.[1]
    throw new EvidenceError(place?'$@'+place:'$','UTF-8 或 JSON 解析失败')
  }
  check(obj(file),'$','需要赛事或单场对象')
  const hash=await sha(copy)
  const source={sha256:hash,bytes:copy.length,origin:'input',generator:unknown,runtime:unknown}
  const data=Object.hasOwn(file,'spec')?await competition(file,hash):await single(file)
  const verification={parsed:true,structure:true,links:'static',resimulated:false,
    checks:data.kind==='cup'?'schedule, content IDs, standings, selected totals, stamp format':
      'roster, bindings, decision membership, event times, HP balance, result',
    strategyInterpreter:false,environmentVerified:false,anomaly:!!data.info.warnings?.length}
  function query(view='inspect',input={}){
    const q=filters(view,input,source)
    const output=view==='inspect'?{level:'L4',views:data.kind==='cup'?['tournament','export']:['team','summary','group','unit','events','export']}:
      data.read(view==='export'&&data.kind==='cup'?'tournament':view,q)
    const hits=output.matches??output.columns??output.events
    const coverage=hits?{count:hits.length}:undefined
    if(coverage){
      if(view==='unit'){
        coverage.assignments=output.assignments.length
        coverage.count+=coverage.assignments
      }
      if(!coverage.count) Object.assign(coverage,missing('none','筛选范围内无匹配项，不能外推到保存步之后'))
      if(data.kind==='match' && Math.max(q.from??0,q.to??0,q.tick??0)>data.info.tick){
        coverage.beyondSave=missing(data.info.result?'exited':'notCollected','超出保存步')
        if((q.from??0)>data.info.tick || (q.tick??0)>data.info.tick) Object.assign(coverage,coverage.beyondSave)
      }
    }
    return structuredClone({analyzer:version,source,kind:data.kind,disclosure,verification,info:data.info,
      view,filters:q,coverage,...output,dictionary:view==='export'?facts:undefined,
      evidence:{root:hash,raw:data.kind==='cup'?'S0':'S1',derived:'S2',dictionary:version,
        precision:'JSON / double',clock:'20Hz',through:data.info.tick,unavailable:facts.unavailable}})
  }
  return {query}
}
export async function openObject(obj){
  // An object does not carry original byte evidence.
  const db=await openBytes(new TextEncoder().encode(JSON.stringify(obj)))
  return {query(...args){
    const result=db.query(...args)
    result.source.origin='object-json-not-original'
    return result
  }}
}
