# 将弈 · 静态战报分析器

仅内部研究。读取已有文件即可查对阵、编组、个人履历与事件。不启动游戏、网页或模拟器。首选 Node.js 26（验收用 Windows x64、v26.14.0），使用原生 ESM、Web Crypto、structuredClone、import.meta.main 及模块加载钩子。无需 npm 安装。低版本未验。

## 在 PowerShell 中使用

在项目根目录运行。以下变量只在当前会话使用。若分析其他可信原件，改对应文件变量。每条命令仅打开所选文件。

```powershell
Set-Location -LiteralPath 'D:\codex\workspace\AIPK'
$runner = @('--import','./replay-analysis/guard.mjs','./replay-analysis/cli.mjs')
$cup = 'mounts-v24/sample.json'
$oo = 'm43-round1/main/late-3-9-4-OO.json'
$dd = 'm43-round1/main/late-3-9-4-DD.json'
$gp = 'm43-round3/trace/A-GP-73024193-P1-v10.json'
$rl = 'm43-round3/trace/B-O1-73024193-RL-v10.json'
node @runner --help
node @runner inspect $cup --json
node @runner tournament $cup --player 0 --opponent 1 --field standard --seed 17 --outcome loss --reason commander --from 900 --to 950
node @runner tournament $cup --ref '/rows/0' --json
node @runner summary $dd
node @runner team $oo --team 0
node @runner group $oo --team 0 --unit 49 --tick 1760
node @runner group $dd --team 0 --unit 49 --tick 1760
node @runner group $gp --rule 3 --column 3 --team 0 --tick 260 --json
node @runner events $gp --attacker 88 --victim 18 --type charge --tick 262
node @runner events $gp --ref '/events/75' --json
node @runner events $rl --victim 50 --from 540 --to 542
node @runner group $rl --unit 32 --from 540 --to 550
node @runner unit $oo --unit 46 --from 327 --to 327
node @runner unit $oo --unit 46 --tick 330 --json
node @runner events $oo --from 2075 --to 2078
node @runner group $oo --from 2077 --to 2080 --json
```

输出默认 Markdown 摘要，附加 `--json` 获取同一视图的完整结构。export 始终输出紧凑 JSON，包括事实字典、名册、索引与存档态，不复制完整策略。原件仍需单独保管。人类输出只摘录部分字段。诊断和加载清单走 stderr，JSON 数据走 stdout。退出码 0 表示成功（含空结果），2 表示参数或证据错误，3 表示读写或内部错误。无参数显示帮助。

### 安全导出

```powershell
$dest = Join-Path $env:TEMP ('gale-static-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $dest
node @runner unit $oo --unit 46 --from 327 --to 327 --out (Join-Path $dest 'member.md')
node @runner export $oo --out (Join-Path $dest 'index.json')
```

使用已有可信目录下的新文件。工具按格式检查扩展名，独占创建，拒绝覆盖任何已存在的文件。不要用 shell 重定向到输入路径，shell 可能先截断原件。任何筛选都可加 `--fileId` 锁定输入 SHA-256。报告默认不写私有机器路径，保管者可用原件哈希关联独立来源清单。

## 能读到什么

- **L0** 支持完整 gale-cup/10、gale-plan/10、gale-m4/4 及 gale-cup/9、gale-plan/9、gale-m4/4 及 gale-cup/8、gale-plan/8、gale-m4/4 及 gale-cup/7、gale-plan/7、gale-m4/4 及 gale-cup/6、gale-plan/6、gale-m4/4 和 gale-cup/5、gale-plan/5、gale-m4/4 赛事及历史 gale-cup/4、gale-plan/5、gale-m4/3 赛事。不同组合不得混用。每行是一组计分结果，方向 0、1 各有状态和事件戳。方向 1 只有戳。--row、--groupId、--directionId 均定位原计分行，结果及 standingsAll 仍按正向和全表口径。--player 和 --opponent 用参赛表下标。--team 为正向阵营，0 左、1 右。胜负按所选参赛者，其次指定阵营，缺省左侧。--reason 支持 commander、both、timeout。时间按终局步筛选。不取出或生成单场。
- **L1** 支持正式 v11、扩容 v16（gale-plan/10，最多 2048 条规则、32768 格数组）、协同 v15（gale-plan/9，含协同表声明）、算法 v14（gale-plan/8，最多 512 条规则）、战术 v13（gale-plan/7、含个人战术存档）和扩展 v12（gale-plan/6、64 格记忆、最多 128 条规则）、combatVersion 2、ruleset 63、movementVersion 1，仍可读取历史 v10，包括初态、中途和终局。未声明移动版的 v10 仅按已有同结构字段读，显示 legacy，不能由此恢复后续规则。拒绝其他版本、实验或轨迹专用结构。summary 和 team 显示至保存步的整段资源及主帅节点。
- **L2** group 按决策时点查询。direct.ids 为原序，members 为按编号排序的集合。incoming/outgoing 给相邻拍共同人。following 看下一拍，change 看同号前一拍，窗口边界仍引用已存的相邻拍。rules 合并同规则列，筛中一个分列也返回其完整规则层。人数变化不等于位移，达到组到位条件不保证人人到位。
- **L3** unit 使用全局成员号，保留出生身份、保存步状态与最后残留命令，事件与获配历史按窗过滤。events 的 --team 和 --unit 包含参与两侧，--attacker 包括命中及发射，--victim 限命中的受害人或坐骑 owner。fire 中 designated 是射击指定对象。--index 是原事件数组下标。未知事件按原序保留且警告，不猜成员。
- **L4** inspect 返回原件身份、输入概要、支持范围。指针相对原件，例 /decisions/26/groups/1。所有编号从零开始，单场保存方向不暗配赛事行。编组指令 t 最早在 t+1 执行，事件取自身步号。时间窗是闭区间，连续分窗下一段从上段末步加一开始。窗口不重置生命池，保存后没有观察值。

## 如何读取局部窗口

分析器输出标识为 `replay-static/1.6`。只读识别战斗 V2 的 v11 至 v16 和 cup/5 至 cup/10。v14 至 v16 的 export.saved.tables 按阵营和声明次序给出保存步的持久数组，无法还原局部变量或未被选中的路径。v13 至 v16 的 export.saved.tactics 按阵营、兵种和序号给出保存步标签与寄存器，不推算每拍信号和选敌登记。策略身份含可选的 unitProgram 和 planner。V2 在途箭须含飞行轨迹。此工具不运行模拟，不验证战果的可复现性。使用旧版结果的调用者需检查分析器标识，再取成员字段和统计值。单场 unit、events、group 共用以下规则。

- `coverage.requested` 为请求闭区间，`coverage.observed` 为实际统计闭区间。无筛选时取 0 至保存步。只给起点时，终点默认为保存步，起点已越界则按该单步处理。`tick` 指定单步，若同时给出范围则该步须在范围内。组按 G 拍、事件按实际步筛选。
- `extent=full` 时，`quality=observed` 表示有匹配。发射记录的命中数可真实为 0。`quality=none` 表示这段没有匹配记录，即使汇总数同为 0，也不能推论其他范围或未采集动作。步兵没有坐骑，离鞍证据为 `notApplicable`。
- `extent=partial` 时，`quality=partial`，`matches` 仅描述已覆盖区间，`beyondSave` 解释截断原因。count、assignments 数量与伤害汇总仅统计 observed。未看到离鞍且请求被截断时不对整窗作否定判断。
- `extent=outside` 时，`observed=null`。中途未采集为 `notCollected`，已结束为 `exited`。空数组只用于列举可返回的行。计数、伤害及适用的离鞍证据等改为含 quality 和 reason 的对象，不可直接取 loss 或把缺值补成 0。

成员的 `identity` 只含固定身份。`saved.unit`、`saved.mount` 和保存命令只对应 `saved.tick`。`saved.firstZero` 记录截至该步的首次归零步及伤害指针，完整导出按 person、mount 各自编号索引。team 和 export 的名册生命值标有 savedTick。局部查询不会重建逐步状态，`historicalState` 标为未采集。

`context` 取窗口起点前最近的决策拍，单独标出 outsideWindow、tick 和原件 ref。该行不计入窗口内事件和成员决策数量，未获令时不向前找旧令。初态无前拍，已阵亡者引用死亡事件，完全超界不推延旧令。OO 的 46 号在第 327 步只带入 t=320 的列 5。t=330 的列 37 最早从 331 步开始影响执行。编组反馈只检查可证明的标记关系，无法凭汇总记录复原个人是否实际到位。

## 作为库复用

`index.js` 导出异步 openBytes(Uint8Array) 和 openObject(解析对象)。前者按原始字节取身份，后者以对象的 JSON 编码取摘要，明确标记 object-json-not-original。返回对象的同步 query(view, filters) 使用和 CLI 同名的参数，数值传整数。一个实例只解析一次，内存中建立事件、成员、列、规则及赛事索引。结果深拷贝，可交错查询。核心无文件系统依赖，未来浏览器须具备安全环境下的 Web Crypto，本轮没有网页接入或浏览器验收。

静态一致只涵盖显式检查。不执行策略、校验表达式合法性、证明生成环境、认证文件来源或还原历史个人命令。静态入口不加载 S3，未实现 S4。缺测状态、层次、公式和兼容边界见[验证报告](../M472B-STATIC-ANALYSIS.md)。即使删去策略正文，双方行为仍可能泄密，不可直接对外披露。

## S3 独立入口（第二轮待评审）

静态命令和 `index.js` 保持 replay-static/1.1。仅在本功能分支增加了 [S3 同版重建](../M472B-RECONSTRUCTION.md)。本轮初始化预算已用完。以下命令只验证磁盘上的证据、读取已导出窗口，不导入模拟器。

```powershell
node replay-analysis/s3/inspect.mjs
node replay-analysis/s3/inspect.mjs 4
node replay-analysis/s3/inspect.mjs 8 --json
```

无参列出样例编号和审计结果。4 是 OO 46 号离鞍及起身，8 是 GP 18 号 258–263 步。也可直接查 [JSON](evidence-s3-final/samples.json) 和 [Markdown](evidence-s3-final/samples.md)。

仅在另行获得重建预算后才能调用 [createSession](s3/session.mjs) 和 [专用重建验证](s3/verify.mjs)。会话需要独占的新账本路径，第一次 `await session.reconstruct('OO')` 才执行正式恢复和双路扫描。同会话重复请求命中已核验索引，释放后再请求会重新计费。只支持 OO、DD、GP、RL 四个固定输入，以及 OO 已核验后的 OO-0、OO-327 和 GP 已核验后的 GP-swap。任一路径失败后停止该会话。下例假定已取得 OO 的核验结果 `db`，查询本身不推进。

```js
import {markdown} from './replay-analysis/s3/query.mjs'
const r = db.query('member', {unit:46, from:320, to:357})
console.log(markdown(r), JSON.stringify(r))
db.query('match', {from:149,to:209})       // 事实范围、事件与在途箭
db.query('decisions', {tick:330})          // P、记忆端点、G、条件还原的落令
db.query('column', {team:0,column:37,from:320,to:350})
db.query('commands', {unit:46,from:320,to:357})
db.query('actions', {unit:46,tick:331})
```

时间取 0–2400 闭区间。决策与列按拍 t 筛选，命令段和行动按最早执行步 t+1 起算。commands 和 actions 可按 team、column、unit 交叉筛选。member 需要全局 unit。默认全窗，建议先限成员和时间，避免生成大对象。命令段返回完整段边界及窗口交集，邻拍关系、保存结果、整段变化属于上下文。逐步状态以 frames 为准。退出后不续写个人帧，射手死后仍可有箭命中。空数组和缺测值不能当成战术判断。所有资料仅供内部评审。

## 专用检查

```powershell
node --import ./replay-analysis/guard.mjs replay-analysis/verify.mjs
```

只读五份固定输入及本目录源码，另有人工数据片段和排他写入保护检查。默认不生成证据文件。可在末尾传一个尚不存在的目录，全部通过后才创建并写入独立证据。不得复用已提交的 evidence 路径。guard 仅放行本分析器文件和清单内的 Node 内建模块，既有游戏模块、比赛入口与项目测试均不在依赖链内。

本次修正见[改前](evidence-fix/before.json)、[改后](evidence-fix/after.json)、[复盘选例](evidence-fix/checks/samples.md)、[同源 JSON](evidence-fix/checks/samples.json)、[运行与哈希](evidence-fix/checks/verification.json)和[拒收记录](evidence-fix/checks/rejections.json)。[初交证据](evidence/)保留原分析器输出。两个目录都不可复用为验收输出路径。

复查内存反例时在项目根目录按下列方式将探针作为标准输入执行。这样可使用与修正前相同的加载白名单。标准输出为探针结果，标准错误输出为模块清单，保存的对照 JSON 将清单放在 loaded 中。

```powershell
$env:NODE_OPTIONS=''
Get-Content -Raw -Encoding UTF8 replay-analysis/review-probe.mjs | node --import ./replay-analysis/guard.mjs --input-type=module
```
