# 将弈 · 静态战报分析器

仅内部研究。读取已有文件即可查对阵、编组、个人履历与事件。不启动游戏、网页或模拟器。首选 Node.js 26（验收用 Windows x64、v26.14.0），使用原生 ESM、Web Crypto、structuredClone、import.meta.main 及模块加载钩子。无需 npm 安装。低版本未验。

## 在 PowerShell 中使用

在含本目录的功能分支工作树运行。以下变量只在当前会话使用。若分析其他可信原件，改对应文件变量。每条命令仅打开所选文件。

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

- **L0** 支持完整 gale-cup/4、gale-plan/5、gale-m4/3 赛事。每行是一组计分结果，方向 0、1 各有状态和事件戳。方向 1 只有戳。--row、--groupId、--directionId 均定位原计分行，结果及 standingsAll 仍按正向和全表口径。--player 和 --opponent 用参赛表下标。--team 为正向阵营，0 左、1 右。胜负按所选参赛者，其次指定阵营，缺省左侧。--reason 支持 commander、both、timeout。时间按终局步筛选。不取出或生成单场。
- **L1** 支持标准 v10、ruleset 63、movementVersion 1，包括初态、中途和终局。未声明移动版的 v10 仅按已有同结构字段读，显示 legacy，不能由此恢复后续规则。拒绝其他版本、实验或轨迹专用结构。summary 和 team 显示至保存步的整段资源及主帅节点。
- **L2** group 按决策时点查询。direct.ids 为原序，members 为按编号排序的集合。incoming/outgoing 给相邻拍共同人。following 看下一拍，change 看同号前一拍，窗口边界仍引用已存的相邻拍。rules 合并同规则列，筛中一个分列也返回其完整规则层。人数变化不等于位移，达到组到位条件不保证人人到位。
- **L3** unit 使用全局成员号，保留出生身份、保存步状态与最后残留命令，事件与获配历史按窗过滤。events 的 --team 和 --unit 包含参与两侧，--attacker 包括命中及发射，--victim 限命中的受害人或坐骑 owner。fire 中 designated 是射击指定对象。--index 是原事件数组下标。未知事件按原序保留且警告，不猜成员。
- **L4** inspect 返回原件身份、输入概要、支持范围。指针相对原件，例 /decisions/26/groups/1。所有编号从零开始，单场保存方向不暗配赛事行。编组指令 t 最早在 t+1 执行，事件取自身步号。时间窗是闭区间，连续分窗下一段从上段末步加一开始。窗口不重置生命池，保存后没有观察值。

## 作为库复用

`index.js` 导出异步 openBytes(Uint8Array) 和 openObject(解析对象)。前者按原始字节取身份，后者以对象的 JSON 编码取摘要，明确标记 object-json-not-original。返回对象的同步 query(view, filters) 使用和 CLI 同名的参数，数值传整数。一个实例只解析一次，内存中建立事件、成员、列、规则及赛事索引。结果深拷贝，可交错查询。核心无文件系统依赖，未来浏览器须具备安全环境下的 Web Crypto，本轮没有网页接入或浏览器验收。

静态一致只涵盖显式检查。不执行策略、校验表达式合法性、证明生成环境、认证文件来源或还原历史个人命令。S3、S4 未实现。缺测状态、层次、公式和兼容边界见[验证报告](../M472B-STATIC-ANALYSIS.md)。即使删去策略正文，双方行为仍可能泄密，不可直接对外披露。

## 专用检查

```powershell
node --import ./replay-analysis/guard.mjs replay-analysis/verify.mjs
```

只读五份固定输入及本目录源码，另有人工数据片段和排他写入保护检查。默认不生成证据文件。可在末尾传一个尚不存在的目录，全部通过后才创建并写入独立证据。不得复用已提交的 evidence 路径。guard 仅放行本分析器文件和清单内的 Node 内建模块，既有游戏模块、比赛入口与项目测试均不在依赖链内。

[复盘选例](evidence/samples.md) · [同源 JSON](evidence/samples.json) · [运行记录与哈希](evidence/verification.json) · [合成拒收记录](evidence/rejections.json)
