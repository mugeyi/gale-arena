import {readFileSync,writeFileSync} from 'node:fs'
import {resolve,extname} from 'node:path'
import {openBytes} from './index.js'
import {markdown} from './format.js'
import {check,EvidenceError} from './facts.js'

const help=`将弈 · 静态战报分析（内部研究，未复算）
node replay-analysis/cli.mjs <视图> <文件.json> [--json] [--out 新文件]
inspect       身份及支持范围
tournament    --row N --groupId ID --directionId ID --player N --opponent N --field 编制 --seed N
              --reason commander|timeout|both --outcome win|draw|loss --team 0|1
summary       单场摘要
team          --team 0|1
unit          --unit 全局编号 [--team 0|1]
group         --column 列号 --rule 下标 --team 0|1 --unit 编号
events        --type 类型 --attacker 编号 --victim 编号 --index 下标 --team 0|1 --unit 编号
export        全部静态资料（默认 JSON，不含策略正文）
赛事、事件、编组可用 --ref "/rows/0" 等指针。组、个人与事件可用 --tick。
赛事、组、事件和个人可用 --from 步 --to 步，含两端。可加 --fileId 原件SHA256。
赛事默认左方视角。退出 0 成功，2 输入或参数错误，3 读写或内部错误。
`
export function run(args){
  if(!args.length||['-h','--help','help'].includes(args[0])) return help
  const [view,file,...opts]=args
  check(file,'input','请指定文件')
  let out, machine=view==='export'
  const q=Object.create(null)
  for(let i=0;i<opts.length;i++){
    if(opts[i]==='--json'){machine=true;continue}
    check(/^--[a-zA-Z]+$/.test(opts[i]),'options','参数格式错误')
    const k=opts[i].slice(2),v=opts[++i]
    check(v&&!v.startsWith('--')&&!(k in q),'options','缺值或重复')
    if(k==='out'){
      check(!out,'out','重复输出')
      out=v
    }else q[k]=['ref','type','field','outcome','reason','groupId','directionId','fileId'].includes(k)?v:
      /^\d+$/.test(v)?Number(v):NaN
  }
  if(out) check(resolve(out)!==resolve(file)&&extname(out)===(machine?'.json':'.md')&&
    !out.replace(/^[A-Za-z]:/,'').includes(':'),'out','须指定独立新文件，扩展名与格式一致')
  return openBytes(readFileSync(file)).then(db=>{
    const r=db.query(view,q)
    const body=machine?JSON.stringify(r,null,view==='export'?0:2)+'\n':markdown(r)
    if(!out) return body
    writeFileSync(out,body,{flag:'wx'})
    return ''
  })
}
if(import.meta.main) try {
  process.stdout.write(await run(process.argv.slice(2)))
} catch(e) {
  const known=e instanceof EvidenceError
  const err=known?e.detail:{quality:'failed',issue:e.code==='EEXIST'?'拒绝覆盖已有文件':'读写或内部错误',code:e.code??'internal'}
  process.stderr.write(JSON.stringify(err)+'\n')
  process.exitCode=known?2:3
}
