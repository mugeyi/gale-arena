# 将弈 · V34 独立策略开发包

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

## 按需阅读

- [官方策略指南](STRATEGY.md)说明可见信息、规则、算法、预算和执行顺序。接口为 gale-plan/11，赛事为 gale-cup/11，战斗 V2。普通、默认 planner、expanded 三档上限分别为 128 KiB、512 KiB、2 MiB。
- [作者工具](kit/tools.md)说明从源码到正式文件、并行自测、失败定位、接敌分析与赛事复算。运行 `node strategy.js help` 查看命令。
- examples/basic.json 可直接参赛。其余源码依次演示分工 flank、跨组信号 relief、搜索 search、协同 coordination、个人战果 feedback 和拦截 intercept。benchmark.json 是空赛程，运行时传入两份不同的正式策略。
- engine/ 存放正式内核和工具，目录结构需保持完整。日常运行 `node strategy.js doctor` 检查运行文件。加 `--resources` 还会检查原始文档和示例。请将示例复制到新文件再修改。续跑须使用原版本和原批次。

可选研究包与赛事包可直接解压到同一目录，分别新增 research/ 和 arena/。两者各自有 README 和 SHA256 清单。核心包独立可用。
