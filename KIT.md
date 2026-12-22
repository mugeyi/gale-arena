# 《将弈》独立策略开发包 v33-CombatV2-r1

**Gale Arena · AI Tactical Arena**　用同一套比赛规则独立开发、对战和复盘 AI 指挥策略。当前地图为《长风隘》（Gale Pass）。

**v33 接敌诊断**　见[分析指南与拦截源码](V33.md)。运行 `node strategy.js trace 17 strategy/intercept.source.json 1 a:lance --summary --radius 3`。仅使用既有正式指令。

**v32 个人战果**　见[字段、归因与整场性能](V32.md)。`node strategy.js build strategy/feedback.source.json mine.json` 编译首份示例，`node strategy.js profile mine.json full` 对照两条执行路径。

**v31 执行诊断**　使用 Node.js 24.2 或更新版本。见[从批量失败到单兵战果](V31.md)。运行 `node strategy.js failures 自测目录` 定位首伤和终局，用 `trace` 或 `review` 加 `--explain` 分析规则与战果。

**v30 扩容**　见[搜索样例、额度和耗时测量](V30.md)。运行 `node strategy.js sample match mine.source.json` 生成多人匹配源码，`node strategy.js profile mine.source.json` 用双方同策略测量下令耗时，另跑参考路径核对战报。随包 V28、V29 说明记录对应版本的用法，当前限制及协议以本页、V30 和策略接口为准。

**v29 自主分工**　见[战术库、候补、选敌、协同表和迁移](V29.md)。用 `node strategy.js expand strategy/coordination.source.json my.source.json` 生成可修改的副本，再用 `node strategy.js build my.source.json team.json` 编译。可用 `node strategy.js check team.json` 查看分项成本。

**v28 自测与复盘**　参阅 [自测、断点续跑和多人跟踪](V28.md)。先运行 `node strategy.js doctor` 核对环境，随后可直接使用下列命令。续跑只使用本批封存的原稿和赛程，旧版测试目录请保留在原环境。

```powershell
node strategy.js trace 17 strategy/spread.json strategy/advance.json a:29,a:35 170 208
node strategy.js test strategy/relays.json my-test --against 0,1 --fields standard,line --seeds 17,19 --stop-after 3
node strategy.js resume my-test --jobs 2
node strategy.js review my-test 1 a:guard,b:lord 0 10
```

本包只运行战斗判定 V2。策略接口为 `gale-plan/11`。请保留目录结构，`combat-v2/` 含运行所需的规则和轨迹表。

解压到空目录，使用 Node.js 24.2 或更高版本，实测 26.14.0。无需 npm 安装或连接主工程。将策略写成 UTF-8 JSON，阅读 [STRATEGY.md](STRATEGY.md) 和 [ARENA.md](ARENA.md)。

```powershell
node strategy.js build strategy/search.source.json my-search.json
node strategy.js check my-search.json
node strategy.js trace 17 my-search.json 1 27 120
node strategy.js build strategy/flank.source.json my-flank.json
node strategy.js check my-flank.json
node strategy.js trace 17 my-flank.json 1 36 0 10
node strategy.js build strategy/relief.source.json my-relief.json
node strategy.js trace 17 my-relief.json 1 0 120
node cup.js check example.json trend.json
node league.js 17 example.json trend.json my-game.json
node cup.js run cup-v2-small.json my-cup.json example.json trend.json
node cup.js verify my-cup.json
```

[算法编程示例](AUTHORING.md#用代码编写策略)包括循环、分支、跨拍数组和按人选令。将 `gale-source/2` 源码编译为带 planner 的参赛 JSON 后交付。默认 planner 支持 512 KiB、512 条规则、8192 格数组及 1048576 预算。每方均可在 planner 加 `"capacity":"expanded"`，使用 2 MiB、2048 条规则、32768 格数组及 2097152 预算。使用新输出文件名。单局可附加 --slopes。策略只用 JSON，不改内核。包中含命令行模拟、赛事和复算模块，未包含网页、历史快照或内部实验。[作者工具](AUTHORING.md)提供命名源码、规则诊断、按成员调试。直接编写正式 JSON 可省略编译。

双方均符合 v5 容量的单场使用 v11，使用 v6 扩容时写 v12，仅使用 [v7 战术指挥](STRATEGY.md#v7-战术指挥) 扩展时写 v13。使用普通 planner 时写 v14，使用 `planner.coordination` 时写 v15。扩容时写 v16，任一方开启个人战果时优先写 v17。v14 至 v17 均包含持久数组。七种格式从开局声明 `combatVersion: 2`、`movementVersion: 1`。请用本版续演。本包拒绝 v2–v10、缺版本字段的中途战报和实验格式。旧档请在隔离目录使用生成时的包复算。原 M4.2 的转向换排、并队、回正和局部绕行继续有效，封闭空间仍可能无法通过。

新赛事使用 `gale-cup/11` 和 `gale-m4/4`。两名自定义选手用[空赛程](cup-v2-small.json)，内置对局可用[示例赛程](cup-v2.json)。另四份赛程 `cup-small.json`、`cup-demo.json`、`mount-cup.json` 和 `bow-cup.json` 也已升级。V2 的 cup/5、cup/6、cup/7、cup/8、cup/9 和 cup/10 仍按各自的策略上限和计费复算，旧赛事 cup/1–4 不可导入。旧策略可以作为新赛程的参赛输入，成绩须重新计算。比较前核对 KIT-MANIFEST.json 中的 engine 和文件 SHA-256，统一 Node 版本、编制、坡速、种子及换边条件。
