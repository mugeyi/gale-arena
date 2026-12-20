# 《将弈》AI 策略开发专项 · P0 与 P1

2026-12-20，在 `main@1a219db47dac25970d49053cdbccc67cfa897dbb` 上实施。开始时有四份未跟踪的 [v5 自审材料](../strategy-audit/README.md)。原检查脚本、数据和验收期望保留。新增内容在本地工作树，尚未提交、推送或对外发布。[任务与验收标准](../ROADMAP.md) · [使用指南](../AUTHORING.md) · [运行结果](results.json) · [证据索引](evidence.json)

## 直接使用

- [独立包 v25](../Gale-Strategy-Kit-v25-CombatV2-r1.zip)在本地生成。干净克隆可在仓库根目录运行 `.\build-kit.ps1`，脚本不会覆盖同名包。
- [三路策应](flank.json)可以直接在对战配置和策略联赛中导入。修改[命名源码](../strategy/flank.source.json)后，用 `node strategy.js build strategy/flank.source.json mine.json` 生成自己的正式 JSON。
- `node strategy.js check strategy-checks/flank.json` 查看明细，`node strategy.js trace 17 strategy-checks/flank.json 1 36 0 10` 查看第 36 号成员的命令与执行。网页可展开[策略检查面板](../.experiments/formal-v2-browser-only-1797738488733/author-bill.png)。

## 源码核对

| 工作 | 入口与关键行为 |
| --- | --- |
| P0 编译 | [编译器](../strategy/compiler.js)展开模块、参数表达式和标签。[生存期分析](../strategy/diagnose.js)包含跨拍读写，用互斥关系分配槽位。仅自动提取重复的全局布尔条件。未执行第三方脚本 |
| P0 校验和调试 | [CLI](../strategy.js)、[赛事](../arena.js)、[单局](../league.js)、[网页](../match-panel.js)共用正式导入检查。决策跟踪在 [orders.js](../orders.js) 记录条件淘汰、配额与评分，在 [sim.js](../sim.js) 记录当步实际改选原因。未给策略开放额外观测。已勘误 `wall.ahead` 排除失马人员的说明 |
| P1 容量 | [统一上限](../plan-limits.js)为 131072 字节、128 条规则、128 次赋值、64 格记忆、32 层、262144 加权节点。文件按 UTF-8 原字节及紧凑 JSON 双重检查。展示偏好、单场、双窗、网页和赛事均使用新上限 |
| P1 选敌 | [计费器](../program.js)按人分配全军 50 个评分名额。优先填入每人开销最高的公式，限于常量配额和主帅人数。按每人最多 50 个候选覆盖兵种缺席时的回退。未减少条件、优先级和查询费。计费明细来自同一遍历 |
| 对局兼容 | [战报](../replay.js)维持 v11 输入的 16 格布局和原字节结果。任一方需要扩展容量时用 v12、`gale-plan/6` 与双方各 64 格。规则数超过 32 的一方混编步行列偏移 128，其他仍偏移 32。`prev` 始终使用规则下标。[静态分析](../replay-analysis/README.md)区分 v10、v11、v12 和相应赛事协议 |
| 赛事兼容 | 新赛程使用 `gale-cup/6` 与 `gale-plan/6`。战斗 V2 的 cup/5 保留原预算与评分总和来核对旧成绩。战斗 V1 档案仍在隔离环境复算。模拟规则维持 `gale-m4/4` |

## 既有实测

[v5 自审](../strategy-audit/evidence.json)记录 39 个公开输入和 26 个不同策略指纹。原版把三条独立 11 节点评分累计为 82500，扩展步骑轮换计 72972，均超过原预算。此前[战斗 V2 迁移证据](../combat-checks/evidence.json)属于原内核。`node strategy-checks/previous.mjs` 用固定 Git 提交的独立副本和原始 ZIP、日志核对当时的结果。旧脚本和哈希不随新版更新。

## 本轮新实测

Windows x64，Node.js v26.14.0，Edge 159.0.4402.72。命令行内核 SHA-256 为 `4326ee63631943785819811136392acc556b110dba22a68cde9574e4facfa310`，本机 ZIP 为 `e7d5b288e8e6786b4bdd9800bab6bebf6839b7e458fa34507e26b545851adf48`。独立包工具另列文件指纹。

| 命令或输入 | 结果 |
| --- | --- |
| `node strategy-checks/test.mjs`，等价于 `npm.cmd run test:strategy` | 通过。39 个输入均接受，26 个指纹与旧费逐一相符。所有新上限及相邻拒绝值通过。262144 接受，262145 拒绝。11 节点三评分合计 27500，扩展步骑轮换 45472，常量 1 名额的四参数 pace 计 1851 |
| 三路策应源码 | 8 条规则、2 次赋值、2 格。自动共享敌骑条件后 53659 → 28712，固定 140 步的 14 次决策命令一致。当前 JSON 若用旧费将是 83712。另测 100 个依次使用的名字合用一格，跨拍冲突名字保持分离 |
| [固定输入对照](test.mjs) | 启用跟踪与关闭跟踪的首步报告相同。另在近敌对照中目标由 99 改为 50，原因是 ignore。128 规则混编在同一方形成列 0、128、32、127、255，核对换边终局、战报静态读取、第 32 步续演。三路策应对内置 1，均衡坡地、种子 20261220，核对杯赛双向、重复验赛及反向单场复算 |
| [三入口对照](../.experiments/plan6-Wq99qP/imports.json) | `league.js 17`、`cup.js check` 和 `strategy.js check` 合计 18 次。合法 128 KiB 全部接受，多一字节、非法 UTF-8、额外字段、名称控制字符和私有观测全部拒绝 |
| `npm.cmd run test:core`、`test:m42`、`test:inputs`、`test:static` | 通过。包含原始战报固定哈希、六编制、1200 条成员跟踪、46 条续演路径、依赖失效与 55 项静态分析验证 |
| `npm.cmd run test:kit` | 隔离解包检查通过。84 个文件、27 个普通策略或说明示例、6 份赛事配置、命名源码编译与诊断跟踪、换边赛、单局、8 项续演 |
| `npm.cmd run test:browser`、`test:browser:duo`、`test:browser:cup` | 通过。网页实际导入 128 KiB、拒绝超限一字节，检查 v12 复算、v11 续演、双窗与联赛。无页面错误 |
| `node cup.js verify .experiments/formal-v2-watch-cup-1797732831037/cup.json` | 既有 cup/5 的 1 组 2 场完整复算通过 |
| `npm.cmd run test:evidence` | 通过。复核 r2 历史索引和原策略样本，再核对新版内核、工具、ZIP、日志和浏览器截图。依赖本机原始实验文件与 Git 历史。仅有仓库源码时可单独跑 `test:strategy` |

调试中，旧双窗校验用例仍假设 35 条规则必然非法，现增加 35 条成功对照并改用 129 条验证拒绝。浏览器超限输入由空白改为合法 JSON 末尾补空格，隔离大小与语法错误。沙箱中的浏览器启动失败，改用本机无头 Edge 通过。正式结果见[本地日志目录](../.experiments/plan6-Wq99qP/)及证据索引。

## 推断与边界

均衡决策频率维持每半秒一次。合成满编 50 对 50、目标兵种缺席、评分成本 260000，单方 `decide` 15 次样本中位 4.82 ms，最高 6.51 ms。该样本用算术树衡量解释器开销，不能代表最慢可写公式、网页帧率或最大规模联赛。当前证据支持容量提升和兼容性。三路策应只作功能示例，未进行外部 AI 正式盲测，不能据此判断竞技强度或 AI 创意提升幅度。P2 的持续任务与跨组反馈、P3 的新脚本执行模式均未纳入本轮。
