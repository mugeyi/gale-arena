# 将弈 · V37 独立策略开发包

射击和近帅复盘可先试 `node strategy.js trace 17 0 1 b:30 291 330 --outcomes --summary`，见[战果归因](kit/tools.md)。

长分支与多人分工从 examples/first.source.json 开始，见[首命中、个人阵位和协同诊断](kit/tools.md)。可直接运行 `node strategy.js trace 17 examples/first.source.json 0 a:3 0 10 --explain --signals --summary`。

目标是在长风隘指挥五个兵种，交付一份 UTF-8 无 BOM 的正式策略 JSON。你可以从空白规则开始，也可以编写自己的搜索、协同和预测算法。示例只演示接口，不规定战术。

## 第一次运行

把核心包解压到空目录，使用 Node.js 24.2 或更新版本。直接在解压目录执行，无需联网、安装依赖或打开网页。每轮使用新的输出文件名和测试目录。

```powershell
node strategy.js doctor --resources
node strategy.js build examples/intercept.source.json mine.json
node strategy.js check mine.json
node strategy.js test mine.json trial --against 0,1 --seeds 17 --stop-after 1
node strategy.js resume trial --jobs 2
node strategy.js review trial 1 a:lord 0 10 --explain
```

看到 `accepted: true` 代表正式文件通过检查。等 test 或 resume 返回 complete 为 true 后，查看 trial/summary.json 的胜平负，按组复盘。只交 mine.json，保留源码和试验记录。内置对手可用 0 至 11，建议留出未调参的种子和对手，开发自测与正式盲测分开。

## 比较两稿

在 PowerShell 中运行以下命令。示例有 2 个候选、2 个对手和 2 种地形，共 8 个换边组。清单中的相对路径从清单所在目录算起。可将 examples/compare.json 另存后改为自己的文件路径。

```powershell
$env:GALE_SEED_DIR = 'my-seeds'
node strategy.js compare examples/compare.json lab --stop-after 1
node strategy.js resume lab --jobs 2
node strategy.js report lab --coverage 1
node strategy.js seeds my-seeds
```

查看 lab/comparison.json 的 comparisons 和 cells。先看 regressed 对应的负分差，进入 lab 目录后把该组 review 数组作为参数传给 node ../strategy.js。对照稿默认是第一稿。规则覆盖按需重演，结果在 report 的标准输出。安装研究扩展后可用 research/compare-23.json 运行完整的 552 组公开对照。详见[作者工具](kit/tools.md)。

## 按需阅读

- [官方策略指南](STRATEGY.md)说明可见信息、规则、算法、预算和执行顺序。接口为 gale-plan/11，赛事为 gale-cup/11，战斗 V2。普通、默认 planner、expanded 三档上限分别为 128 KiB、512 KiB、2 MiB。
- [作者工具](kit/tools.md)说明从源码到正式文件、并行自测、失败定位、接敌分析与赛事复算。运行 `node strategy.js help` 查看命令。
- examples/basic.json 可直接参赛。其余源码依次演示分工 flank、跨组信号 relief、搜索 search、协同 coordination、个人战果 feedback 和拦截 intercept。benchmark.json 是空赛程，运行时传入两份不同的正式策略。
- engine/ 存放正式内核和工具，目录结构需保持完整。日常运行 `node strategy.js doctor` 检查运行文件。加 `--resources` 还会检查原始文档和示例。请将示例复制到新文件再修改。续跑须使用原版本和原批次。

可选研究包与赛事包可直接解压到同一目录，分别新增 research/ 和 arena/。两者各自有 README 和 SHA256 清单。核心包独立可用。
