# 《将弈》独立战斗实验 · 第十一轮

[放行评审](DECISION.md) · [实测报告](ROUND-11.md) · [动作交接](MOTION.md) · [证据索引](evidence.json)

[5205 对照 K 与 L11](http://127.0.0.1:5205/#file11.K.L11.0) · [5206 对照 K 与重叠恢复原周期](http://127.0.0.1:5206/#captains.K.overlap11.0)

两个服务均只监听本机并从独立包提供只读资源。5205 对应 `evidence.build`。5206 在独立进程中追加 `overlap11`，导出使用 `evidence.comparison` 标识版本。浏览器的 `manifest.build` 标识展示资源集合，分别对应索引的 `app` 与 `controlApp`。不要用实验导出替换正式回放。启动时若端口已用，先核对版本或另选空闲端口，保留其他窗口的进程。

## 快速复核

在项目根目录用 PowerShell 和本项目已有依赖运行。原始证据都在本机，单独复制此目录无法运行历史复验。需要第十轮 K 与第十一轮完整副本、相应 `.experiments`、冻结的 Node v26.14.0。浏览器验证另需项目已有的 Playwright 和本机 Edge。

```powershell
$e = Get-Content -LiteralPath combat-lab/eleven/evidence.json -Raw -Encoding UTF8 | ConvertFrom-Json
$root = $e.root
node combat-lab/release/check.mjs
node combat-lab/eleven/check.mjs
```

前两项检查只读。[校验脚本](check.mjs)逐一核验两包文件、171 项不变内容、实验脚本、两套浏览器截图和索引内的汇总与分片。复算统计时按索引原序传入已有记录。命令会新建一份汇总，不更新原索引。

```powershell
$folders = foreach ($item in $e.files.PSObject.Properties) {
    Split-Path -Parent (Join-Path '.experiments' $item.Value.path)
}
node combat-lab/eleven/summary.mjs $root @folders
```

启动观战时分别在两个终端执行以下命令，各终端先按上面两行设置 `$e`、`$root`。服务已经启动时可直接用页首链接。

```powershell
node combat-lab/eleven/viewer.mjs $root 5205
node combat-lab/eleven/control.mjs $root 5206
```

空格播放或暂停。方向键微调 1/16 步，Shift 加方向键整步移动。点击交手记录返回首次接触时刻。命中反馈取分数步，扣血在整数步末处理。5205 说明弹窗沿用简写 L，正式实验键为 `L11`，请用导出键识别。旧历史分支 `L` 保持原义。

## 本轮实际执行的入口

以下把重复调用合并成 PowerShell 循环。每次调用首行输出新目录，所有写入都用新目录和独占创建。本轮封包运行了 `node combat-lab/eleven/pack.mjs`。如工作树游戏快照或父包与索引不一致，封包会停止。使用现存冻结包复核无需再封包。校准期另用过 `review.mjs`、`opening.mjs` 和 `repro.mjs`，历史试样见索引 `calibration`，只用于定位与回归。先导版本与本轮候选版本分开识别。

下列示例让下游读取本轮索引里的原始分片。重跑整个流水线时可将 `Get-StudyDirectory` 返回值切换为各次输出的实际新目录，并把同一次运行的记录按索引原序汇总。计时建议独立运行。

```powershell
function Get-StudyDirectory([string]$Key) {
    Split-Path -Parent (Join-Path '.experiments' $e.files.$Key.path)
}
$lab = 'combat-lab/eleven'
$groups = @('mass','fresh','blind','small','mix','sizes','force','meet')
$names = @(foreach ($group in $groups) {
    foreach ($i in 0..5) { "$group$i" }
}) + @('fort','probe','matrix','dense','cavalry','arrows')
foreach ($mode in $names) { node "$lab/study.mjs" $root $mode }
$series = @($names | ForEach-Object { Get-StudyDirectory $_ })
$normal = $series[0..41]
foreach ($i in 0..5) {
    node "$lab/approach.mjs" $root (Get-StudyDirectory "meet$i")
    $batch = @('mass','fresh','blind','small','mix') | ForEach-Object { Get-StudyDirectory "$_$i" }
    node "$lab/limited.mjs" $root $i @batch
}
foreach ($i in 0..3) { node "$lab/incidents.mjs" $root $i @normal }
foreach ($i in 0..11) { node "$lab/confirm.mjs" $root $i @series }
$confirmed = @(0..11 | ForEach-Object { Get-StudyDirectory "confirm$_" })
node "$lab/tails.mjs" $root @confirmed @normal
foreach ($i in 0..11) { node "$lab/holdout.mjs" $root $i }

$poses = Split-Path -Parent (Join-Path '.experiments' $e.calibration.repro11.path)
node "$lab/receiver.mjs" $root $poses
node "$lab/lifecycle.mjs" $root (Get-StudyDirectory matrix)
node "$lab/witness.mjs" $root (Get-StudyDirectory cases)
$first = @('matrix','probe','dense','cavalry') | ForEach-Object { Get-StudyDirectory $_ }
node "$lab/first.mjs" $root @first
node "$lab/verify.mjs" $root
$replay = @('mass4','small3','meet1','blind2','sizes0') | ForEach-Object { Get-StudyDirectory $_ }
node "$lab/replay.mjs" $root @replay
node "$lab/web.mjs" $root
node "$lab/control-web.mjs" $root
node "$lab/timing.mjs" $root
node "$lab/control-cost.mjs" $root (Get-StudyDirectory cost)
```

[分片设计](study.mjs)中 `mass/fresh/blind` 均为 K 的既有种子。第十一轮没有外部盲测。初轮对照后的[追加样本](holdout.mjs)只比较 K 与 `overlap11`。汇总中的 `paired` 为 L11 相对 K，`paired_overlap11` 为重叠恢复对照相对 K。普通内置策略、指定阵型、定点拒马、短时专项及性能运行分开计算。报告所说的超时是两名主将存活到第 2400 步，慢于 50 ms 的逻辑步另计。

## 防守方专项复核

主索引冻结后追加的[分阵营复核](side/direction.mjs)沿用 `holdout0…11` 中的 24 个接敌输入。命令第一行各执行一遍 K 和 overlap11，比对报告、判定和全场统计，另建证据。后两行仅校验[已交付的分阵营明细](../../.experiments/eleven-direction-1797708889130/direction.json)。该记录单列，未计为新增输入，也未覆盖已封存的 105 份主记录。原文件 SHA-256 为 `3e15dae42918fbcb6e8c9bcbc1651f941328c2138c795737a20d60e2c730e3da`。

```powershell
node combat-lab/eleven/side/direction.mjs $root
node combat-lab/eleven/side/direction.mjs $root .experiments/eleven-direction-1797708889130
Get-FileHash -LiteralPath .experiments/eleven-direction-1797708889130/direction.json -Algorithm SHA256
```

统计中 `teams[0]` 是进攻方，`teams[1]` 是防守方。只取由进攻方发起的冲锋和防守方形成的拒马，逐次比对取消与同一步触马。全场双方冲锋数据仍保留在 `groups.other_pike` 和 `groups.other_shield`。
