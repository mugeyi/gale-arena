# 将弈 · 第九轮独立战斗实验场

[本轮结果](ROUND-9.md) · [候选规则、接入和回退](CANDIDATE.md) · [动作交接](MOTION.md) · [证据索引](evidence.json)

在项目根目录使用 Windows PowerShell 与项目 Node v26.14.0。无需改正式游戏的端口、启动脚本或配置。只读浏览入口为 [127.0.0.1:5202](http://127.0.0.1:5202/)。服务只接受本机回环地址。若当前实例已在运行，可直接打开。新启动时选空闲端口。

```powershell
$lab = 'combat-lab/joint'
$root = '.work/combat-joint-1797700429061'
node "$lab/viewer.mjs" $root 5202
```

默认左侧 I 为第八轮对照，右侧 J 为第九轮。选择单项对照时，左侧会关闭对应机制。二者读同一个输入。可换边、逐步、0.1 倍慢放和导出。勾选「全员」能看见与当前交手对无关的事件，点记录跳转。薄荷色、金色等辅助线只能用作判定解释。

| 场景 | 推荐观察 |
| --- | --- |
| [主将骑战](http://127.0.0.1:5202/#captainCut.I.J.0) · [双将](http://127.0.0.1:5202/#captains.I.J.0) | 首次挥空、接触马颈和骑手、后续剑面权重 |
| [换装失马](http://127.0.0.1:5202/#changeLance.I.J.0) · [落马步战](http://127.0.0.1:5202/#loseHorse.I.J.0) | 第 7 步落马、37 步起身，取消的动作不应恢复 |
| [友军封线](http://127.0.0.1:5202/#shutLine.shot9.J.0) · [让出射线](http://127.0.0.1:5202/#freeLine.shot9.J.0) | 临射收弓和正常离弦，箭在空中仍会被截 |
| [密阵](http://127.0.0.1:5202/#closeFiles.row9.J.0) · [骑兵纵列](http://127.0.0.1:5202/#columnRide.ride9.J.0) | 等待后重新验路、前排先撞、后排让行 |
| [双人拒马](http://127.0.0.1:5202/#pairWall.wall9.J.0) · [背向](http://127.0.0.1:5202/#turnWall.wall9.J.0) | 第 74 步枪尖接触，背向对照不触发 |
| [五兵混战](http://127.0.0.1:5202/#allFive.I.J.0) | 兵种、战损、盾挡、人伤马伤和命令变化 |

## 从已封存的输入复验

仅写新建的 `.work/combat-joint-*` 和 `.experiments/joint-*`。目录已存在时直接失败。各脚本第一行输出新目录。每个系列包含原始输入、规则、统计、重复和换边签名。先确认资源锁定和运行时，再运行需要的检查。基准计时宜单独运行。

```powershell
$lab = 'combat-lab/joint'
$root = '.work/combat-joint-1797700429061'
$sample = '.experiments/joint-sample-1797700416013'
$evidence = Get-Content "$lab/evidence.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$series = $evidence.files.PSObject.Properties | ForEach-Object {
  Split-Path -Parent (Join-Path '.experiments' $_.Value.path)
}
node "$lab/checks/summary.mjs" $root @series
node "$lab/checks/verify.mjs" $root
node "$lab/checks/motion.mjs" $root $sample
node "$lab/checks/lifecycle.mjs" $root '.experiments/joint-matrix-1797700444343'
node "$lab/checks/witness.mjs" $root '.experiments/joint-lifecycle-1797700749518'
node "$lab/checks/web.mjs" $root
node "$lab/checks/replay.mjs" $root '.experiments/joint-small2-1797700482174' '.experiments/joint-small4-1797700482432' '.experiments/joint-mass0-1797700445137' '.experiments/joint-fort-1797700444880'
node "$lab/checks/timing.mjs" $root
node "$lab/checks/pressure.mjs" $root
```

上面的汇总命令复核原证据。要全部重测，另依次运行以下命令。使用新输出重做汇总时，把对应的目录换为新目录，同名系列只接收一次。浏览器试验使用项目内 Playwright 与本机 Edge，服务绑定临时回环端口。计时不计图形渲染。

```powershell
foreach ($mode in 'matrix','probe','cavalry','fort','arrows','dense') {
  node "$lab/checks/study.mjs" $root $mode
}
foreach ($shard in 0..5) {
  node "$lab/checks/study.mjs" $root "small$shard"
  node "$lab/checks/study.mjs" $root "mass$shard"
  node "$lab/checks/paired.mjs" $root $shard
}
```

## 新建实验副本

[freeze.mjs](freeze.mjs) 校验第八轮包和动作窗口复核目录。共享资源更新后，清单不再一致会中止，需要先确认新的动作交付。复现本轮可直接使用下方冻结目录。打包只在内存中做逐处唯一匹配，再将结果排他写入新目录。contact.js 使用的 keys.js 在独立打包时由采样数据生成。私有试验不向正式回放、正式观战或策略包注册。

```powershell
node "$lab/freeze.mjs"
$rig = '.work/combat-joint-rig-1797699192710'
node "$lab/sample.mjs" $rig
node "$lab/pack.mjs" $rig $sample
```

本轮保留全部旧资源、报告和中间试验。判定版本由独立包的 trial.json 识别，观看版由 viewer.mjs 追加独立指纹。复验使用证据索引指定文件，不按目录时间猜测版本。
