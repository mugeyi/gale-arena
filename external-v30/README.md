# v30 独立评测窗口

当前只完成公开与合成验收。未募集独立作者，未读取未开放策略，未生成正式盲测成绩。下面的流程只在组织者独立管理的环境进行。给作者相同的原包、指令和时间额度。封存前不公开他人提交、评测种子或中间成绩。

## 给作者的指令

> 使用统一的《将弈》v30 r1 开发包，在组织者规定的时间内独立开发一套六编制、平地与坡地通用的最强策略。你的目标是对未见对手换边后的总积分。先运行 `node strategy.js doctor`，参阅 V30.md、STRATEGY.md 和 AUTHORING.md。你可以从空白文件开始，也可以用 `node strategy.js sample match mine.source.json` 生成可改的策略。可用 `planner.capacity` 的 `expanded` 档。允许在本地搜索、编译、跟踪和对公开对手自测。提交一份最终 UTF-8 成品 JSON，另附使用过的全部调试种子、耗时和遇到的具体限制。保持内核原样，不读取其他作者的提交。

## 组织者操作

原包 `Gale-Strategy-Kit-v30-CombatV2-r1.zip` 的 SHA-256 为 `a30dbc67832ecc80f428eacf2a965e025be62d3a99356ea7c5a4282b463ef920`，本轮环境为 Windows x64、Node v26.14.0。核对下载原件后解压到新目录。在包根运行下列命令，将 [evaluate.mjs](evaluate.mjs) 放在包目录的上一级。脚本校验固定清单和全部列入清单的文件。自行重打包可能改变 ZIP 指纹，不能据此认定与冻结包字节一致。

**公开练习**只用种子 17 和内置「双翼奔袭」。六种编制各跑两种地形，12 组 24 场，输出标为 `practice`，不能计入盲测。

```powershell
node strategy.js sample route my-route.source.json
node strategy.js build my-route.source.json my-route.json
node ../evaluate.mjs practice ../practice my-route.json
node cup.js verify ../practice/flat-17.json
node cup.js verify ../practice/slopes-17.json
```

**独立复测**使用 2 至 16 份作者成品，每位作者一份，开发时间额度相同。组织者核实作者相互独立、未接触对手后准备 `registration.json`。下面以两位作者各 90 分钟为例。`minutes` 与文件传入顺序相同。`excluded` 是全体作者开发、调参、演练和已知对照的种子并集，必须加上实际使用的其他种子。脚本额外排除 17、19。声明与种子完整性需由组织者独立核实。

```json
{"independent":true,"unseen":true,"minutes":[90,90],"excluded":[17,19,173,5147,7901,29017,30017,4294967295]}
```

```powershell
$lock = node ../evaluate.mjs seal ../sealed ../registration.json ../a.json ../b.json
node ../evaluate.mjs run ../sealed $lock ../blind-result
```

封存先校验原始字节与参赛身份，再抽取三个互异的新种子。把首次打印的清单指纹保存在赛场目录以外，复测时用该值核对，禁止重抽或事后替换。封存目录包含完整策略和未公开种子，只供组织者保管。`run` 再校验工具、包、运行环境、原稿和身份。可用 `GALE_WORKERS` 选择 1 至 6 个并行任务。

- 每对作者 6 编制 × 2 地形 × 3 种子，共 36 组 72 场。使用原生 `arena.tournament`，同组双方换边并核验镜像，计分一次。胜 3 平 1 负 0。
- 每地形每种子一份原生 cup/10。`summary.json` 给出全体积分、原件指纹和场数。用同包 `node cup.js verify 文件名` 逐份复算，保留两个方向的状态和有序事件指纹。遇到复算失败、环境不符或种子泄露时单列该批。
- 先分别记录完赛率、违规与超支、选令空缺、最重的计算、执行与预期偏差，再比较不同编制和对手。只用 v30 参赛者的排名无法估计版本净收益。需要版本对照时，另外组织同时间额度、相同条件、独立留存的原额度组，预先登记分组，避免把同作者不同版本当成独立对手。
- 只向开发窗口提供经授权的汇总或脱敏失败样本与正常对照。原始赛事含完整策略，不能直接回传或当开发样本。
