# 将弈 · 作者工具

所有命令以 `node strategy.js` 开头。使用相对路径时以当前工作目录为准。请在不同小节使用新的输出文件名。策略接口见 [官方指南](STRATEGY.md)。

| 目标 | 子命令与参数 |
| --- | --- |
| 核验环境 | doctor 检查内核、工具和入口。doctor --resources 同时检查出厂资料。 |
| 写算法 | sample route 或 match 或 forecast，随后给出新源码文件名和可选规模。expand 可展开战术模块。 |
| 提交前检查 | build 源码 输出文件，随后 check 正式文件。profile 文件 full 对照整场执行路径。 |
| 双向自测 | test 策略 新目录 --against 0,1 --fields standard,mixed --terrain flat,slopes --seeds 17,19 --jobs 2 |
| 断点与分析 | 用 --stop-after 1 暂停，resume 目录 --jobs 2 继续，failures 目录 定位失败。review 目录 组号 选择器 起步 止步 复盘。 |
| 单场与赛事 | match 接受内置编号或正式文件。cup run 在赛程 entries 后追加正式文件，verify 复算，replay 导出单场。 |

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
