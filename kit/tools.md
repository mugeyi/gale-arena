# 将弈 · 作者工具

所有命令以 `node strategy.js` 开头。使用相对路径时以当前工作目录为准。请在不同小节使用新的输出文件名。策略接口见 [官方指南](STRATEGY.md)。

| 目标 | 子命令与参数 |
| --- | --- |
| 核验环境 | doctor 检查内核、工具和入口。doctor --resources 同时检查出厂资料。 |
| 快速检查 | check 正式文件 --brief 显示档位、总费、余量、各类成本、前三热点和警告。 |
| 对照实验 | compare examples/compare.json lab，report lab --coverage 1，resume lab |
| 写算法 | sample route 或 match 或 forecast，随后给出新源码文件名和可选规模。expand 可展开战术模块。 |
| 提交前检查 | build 源码 输出文件，随后 check 正式文件。profile 文件 full 对照整场执行路径。 |
| 双向自测 | test 策略 新目录 --against 0,1 --fields standard,mixed --terrain flat,slopes --seeds 17,19 --jobs 2 |
| 断点与分析 | 用 --stop-after 1 暂停，resume 目录 --jobs 2 继续，failures 目录 定位失败。review 目录 组号 选择器 起步 止步 复盘。 |
| 单场与赛事 | match 接受内置编号或正式文件。cup run 在赛程 entries 后追加正式文件，verify 复算，replay 导出单场。 |

## 候选比较和退化定位

清单为 UTF-8 JSON。candidates 和 opponents 各至少一个，允许正式 JSON、算法源码和 0 至 11 的内置编号。相对路径按清单位置解析。正式策略 ID 相同会拒绝，候选互相同名可以比较。默认 fields 为 ["standard"]、terrain 为 ["flat"]、seeds 为 [17]。可选 purpose 为 practice、development（默认）或 holdout。清单内的用途只作记录，不证明独立性。

```powershell
node strategy.js compare examples/compare.json trial35 --jobs 2 --stop-after 3
node strategy.js report trial35
node strategy.js compare examples/compare.json trial35 --resume
node strategy.js report trial35 --base 1 --coverage 1
```

每稿单独和每个对手换边，按对手 ID、编制、地形和种子配对。每 15 个对手和 64 枚种子自动分片。旧 test 仍接收单批输入。首次启动需要新的输出目录，experiment.json 和 original-* 固定原件与环境。中断后 resume 目录从原件恢复，compare 清单 目录 --resume 还检查当前文件和清单。只有完整时生成 comparison.json。报告优先用 report 重新核验分片，删除一组后原来的完成文件只是快照。不要在同一目录中并行启动多个写入者。

- complete 为 false 时，ranking 为 null，缺组以 missing 单列。pairedDelta 仅统计双方都有结果的条件。reused 为本次无需模拟的组数，其中 imported 来自另一个实验。每一组含正反两个方向，计分一次。
- candidates 按清单顺序记录胜平负、分项 parts、最弱项 weakest。cells 的 results 同序，null 表示缺失。comparisons 的 changes 以从零开始的 index 指向 cells，delta 为当前稿积分减基准积分。默认第 0 稿为基准，report --base 可切换。leaveOneOut 依次去掉一枚种子重排，只在至少两签且完整时提供。
- 每个 results 项含分片目录、从 1 开始的组号、双向指纹、己帅首伤、敌帅首伤、首次落马和复盘参数。进入实验目录，把 review、fallReview 或 terminal 参数数组逐项传给策略工具，无须拼接 shell 命令。也可在包根运行 `node strategy.js failures trial35/batch-1`。
- report 默认只读缓存。加 --coverage N 会优先选有退化的完整条件，对相同条件下全部候选逐一复算与跟踪。coverage 给出取样分母、实际人拍的提名 offers、领令 wins、候补轮次和落选原因。unobserved 只表示该样本未见领令。不会自动判为死代码，也无法单凭领令判断战术收益。
- 下一轮可运行 `node strategy.js compare 新清单.json 新目录 --reuse trial35`。仅复用同用途、同环境、双方原始字节与编译指纹相同且条件相同的完整组。其他组照常模拟。缓存校验用于本地实验，正式赛事仍需独立封存和 cup verify。

## 开发种子与错误定位

PowerShell 可在实验前设置 `$env:GALE_SEED_DIR = 'my-seeds'`。每次由 strategy.js 启动 compare、test、resume、profile、match、trace、review 或 cup run，开跑前记录拟使用的种子。中断也排除整批，profile 使用 17。建议只在作者环境开启，勿将正式赛签值混入。用 `node strategy.js seeds my-seeds other.json` 合并去重，外部文件可为整数数组、带 seeds 的对象或试验清单。回传时只取 seeds，保留本地路径和凭证在本机。外部脚本和未开启记录的实验需要自行补入。可用 `Remove-Item Env:GALE_SEED_DIR` 关闭。

1. Node 版本不足时用 node -v 核对，最低 24.2。doctor --resources 失败时查资料是否移动，普通 doctor 也失败则重新解压原包。
2. check 收到带 source 的源码时先 build。正式稿建议 UTF-8 无 BOM。检查体积与档位，普通、planner、expanded 分别为 128 KiB、512 KiB、2 MiB。
3. 多个信号共享一份固定费。空 planner 也有 1100 费，已进入此档开启 feedback 不重复收取；局部调查 survey 固定费为 5000。静态热点不等于实际耗时，后者用 profile 实测。
4. 标签用源码 label 与 ref。单条 order 在名额落选后不自动回退，需要候补时用 orders。possible-shadow 需结合实际覆盖检查。
5. 单局选编制用 `node strategy.js match 17 0 1 mounted.json --field mounted --slopes`，批测用 --fields。trace 和 review 使用步前编号，查看结算 2400 请用 2399，或只加 --summary。选择槽位用 a:0，组号从 1 开始。

## 从生成到换边

```powershell
node strategy.js sample match idea.source.json
node strategy.js build idea.source.json idea.json
node strategy.js check idea.json
node strategy.js match 17 idea.json 1 single.json
node strategy.js cup run examples/benchmark.json result.json idea.json examples/basic.json
node strategy.js cup verify result.json
node strategy.js cup replay result.json 1 swapped.json --swap
```

同编制和种子打两场，换边后按组计分，胜平负分别为 3、1、0 分。单场只适合定位问题。保存原 ZIP、环境、源码、编译结果和试验目录。续跑读取封存输入，修改策略后请另开一批。旧赛果请保留原工具复算。引擎内部的 cup.js 与 league.js 在主工程仍可直接使用。

## 试用协同与个人战果

```powershell
node strategy.js expand examples/coordination.source.json team.source.json
node strategy.js build team.source.json team.json
node strategy.js build examples/feedback.source.json feedback.json
node strategy.js trace 17 feedback.json team.json a:bow 600 610 --explain
```
