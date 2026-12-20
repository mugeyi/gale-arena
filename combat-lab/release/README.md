# 第十轮独立战斗实验场

[评审报告](ROUND-10.md) · [放行与回退](DECISION.md) · [动作交接](MOTION.md) · [文件指纹](evidence.json) · [数据汇总](../../.experiments/release-summary-1797706386334/summary.json)

## 观战

在本机打开[第十轮实验场](http://127.0.0.1:5204/)。左、右共用输入与时钟。J 为第九轮，K 为第十轮。两边均使用动作窗口 r3。用“右组首次判定”定位，再切到 0.1 倍速或逐步查看。生命与事件随时间显示，战斗收支可勾选“只算到当前步”。导出为实验记录。

| 入口 | 建议观察 |
| --- | --- |
| [盾击](http://127.0.0.1:5204/#bash10.two10.K.0) · [枪尖](http://127.0.0.1:5204/#thrust10.two10.K.0) | 仅改变分段，对照 06 和 09 首触时刻 |
| [密阵](http://127.0.0.1:5204/#closeFiles.gap10.K.0) | 粗测受阻、同目标换枪线、侧移、等待与再次接触 |
| [接敌列枪](http://127.0.0.1:5204/#runWall10.wall10.K.0) · [驻守](http://127.0.0.1:5204/#pairWall.J.K.0) | 来骑预备、枪尖先触与冲锋取消分别显示 |
| [挡箭](http://127.0.0.1:5204/#shutLine.free10.K.0) · [冲锋](http://127.0.0.1:5204/#columnRide.ride10.K.0) | 临射取消、后骑让行的反事实对照 |
| [落马换装](http://127.0.0.1:5204/#changeLance.J.K.0) · [五兵种](http://127.0.0.1:5204/#allFive.J.K.0) | 切换取消、落马后禁攻与再动 |

[观战截图](../../.experiments/release-web-1797705688518/runWall10.png) · [窄屏截图](../../.experiments/release-web-1797705688518/mobile.png)。端口 5204 独立于 5202、5203。需要重启时在项目根目录运行以下命令，仅在端口空闲时启动，前台服务可用 Ctrl+C 停止。

```powershell
$lab = '.work/combat-release-1797705643651'
node combat-lab/release/check.mjs
node combat-lab/release/viewer.mjs $lab 5204
```

## 复验

Windows PowerShell 从项目根目录运行。使用项目已有 Node v26.14.0、Three.js 0.187.0、Playwright 和 Edge。无需正式构建。以下为本轮实际脚本及参数的串行复现方式，执行时曾按输入分组并行，计时单独运行。

- `check.mjs` 只读核验冻结包、生成脚本、汇总、52 份候选证据、截图及 43 份调试记录，数据路径相对根目录下的 `.experiments/`。
- `node combat-lab/release/pack.mjs` 从 `.work/motion-joint-6f1bf2a-r3/lab` 装配新的 `.work/combat-release-<时间戳>/`。先核对游戏快照，源文件替换位置必须唯一。游戏基线变动后可直接用已冻结副本复验。不要对正式目录运行替换或改写旧清单。
- 各专项脚本第一行输出新建的 `.experiments/release-<项目>-<时间戳>/`。下列命令保留本次冻结副本，数据写入新目录。每次传入当前运行生成的前置证据路径，避免混包。时间戳、运行成本和脚本清单可能变化，比较时应区分模拟摘要与整个证据文件哈希。
- 本轮早期诊断为 `node combat-lab/release/inspect.mjs .work/motion-joint-6f1bf2a-r3/lab mass0 J` 至 mass5。调试包名及指纹见 calibration 字段，保留原始观察。最终包可以将根改为 $lab、版本改为 K 另做观察。部分临时分支和观察字段后来调整，旧数据不加入最终汇总。

```powershell
$lab = '.work/combat-release-1797705643651'
function Invoke-ReleaseStudy {
    param([string]$ScriptName, [string[]]$Parameters)
    $log = @(node "combat-lab/release/$ScriptName.mjs" $lab @Parameters)
    if ($LASTEXITCODE -ne 0) { throw "Failed $ScriptName $Parameters" }
    return $log[0]
}
$results = [ordered]@{}
foreach ($seriesName in @('mass','small','fresh','blind')) {
    foreach ($i in 0..5) {
        $key = "$seriesName$i"
        $results[$key] = Invoke-ReleaseStudy study @($key)
    }
}
foreach ($i in 0..5) { $results["compare$i"] = Invoke-ReleaseStudy contrast @("mass$i") }
foreach ($i in 0..5) { $results["mix$i"] = Invoke-ReleaseStudy mix @("$i") }
foreach ($key in @('probe','matrix','cavalry','fort','dense','arrows')) {
    $results[$key] = Invoke-ReleaseStudy study @($key)
}
$results.poses = Invoke-ReleaseStudy motion @('.experiments/joint-sample-1797700416013')
$results.cases = Invoke-ReleaseStudy lifecycle @($results.matrix)
$results.verified = Invoke-ReleaseStudy verify
$results.witness = Invoke-ReleaseStudy witness @($results.cases)
$results.browser = Invoke-ReleaseStudy web
$results.precision = Invoke-ReleaseStudy resolution @($results.probe,$results.matrix)
$allMatches = foreach ($seriesName in @('mass','small','fresh','blind','mix')) {
    foreach ($i in 0..5) { $results["$seriesName$i"] }
}
$results.incidents = Invoke-ReleaseStudy incidents $allMatches
$results.rewind = Invoke-ReleaseStudy replay @($results.mass5,$results.small5,$results.fort,$results.blind0)
$results.cost = Invoke-ReleaseStudy timing
$results.symmetry = Invoke-ReleaseStudy symmetry @($results.mass5,$results.fresh5,$results.blind5)
$folders = @($results.Values)
node combat-lab/release/summary.mjs $lab @folders
```

只需用已交付的数据重算汇总时，可执行以下命令。不会更新 evidence.json。

```powershell
$index = Get-Content -LiteralPath combat-lab/release/evidence.json -Raw -Encoding UTF8 | ConvertFrom-Json
$folders = foreach ($item in $index.files.PSObject.Properties) {
    Split-Path -Parent (Join-Path '.experiments' $item.Value.path)
}
node combat-lab/release/summary.mjs $index.root @folders
```

## 如何读数据

- mass、small 各 6 片，每片 8 局。fresh、blind 各 6 片，每片 2 局。blind 指冻结前未用于调参的新种子，策略仍取内置库。mix 是同四个策略组合在三种原生编成的独立对照。fort 是纯枪阵机制试验。
- 每个 series.json 保留输入、分支、状态／事件／判定签名及统计。每个 contrast.json 包含同一批首种子的单项关闭试验和步末观察。额外统计、图像、归档和历史回归分别见索引中对应路径。
- [参数表](options.js)中的 only10 只提高分段。two10 将主动枪刺及盾击设成两段，J 原本对骑主动枪刺为四段。four10、fine10、ref10 取 4、16、32 段。gap10 关闭新择线和侧移，feet10 只关侧移，pace10 恢复原再动。wall10 关提前列枪和额外前送，shortWall10 只恢复 11 cm 前送上限。free10 关闭临射检查，bow10 延长等待，ride10 关闭后骑让行。
