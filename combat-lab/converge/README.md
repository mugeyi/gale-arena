# 第八轮 · 合战实验场

[本机打开迎骑对照](http://127.0.0.1:5200/#horseFront.oldRide.I.0)　[验收报告](ROUND-8.md)　[规则方案](RULES.md)　[动作交接](MOTION.md)　[正式接入与回退](INTEGRATION.md)

左、右组各从同一输入独立推演。默认 H 对 I。灰线为枪杆，金线为有效段或箭路，青线为盾，红点为首次接触。点交手记录定位，方向键微调 1/16 步，Shift 加方向键走整步。可双组换边、按队查看、只统计到当前帧、导出私有 JSON。空格切换暂停。受击显示在步末结算，时间轴上的接触点可早于扣血。

| 查看内容 | 对照 |
| --- | --- |
| 迎面马颈、对冲、稳固枪阵 | [提前起手](http://127.0.0.1:5200/#horseFront.oldRide.I.0) · [对冲](http://127.0.0.1:5200/#opposed.oldRide.I.0) · [拒马](http://127.0.0.1:5200/#braceCav.H.I.0) |
| 远程与齐射 | [散布](http://127.0.0.1:5200/#battle.oldSpread.I.0) · [残血目标](http://127.0.0.1:5200/#oneLeft.oldGroup.I.0) · [两批开弓](http://127.0.0.1:5200/#twoWaves.oldGroup.I.0) |
| 撤射与保护 | [早两步](http://127.0.0.1:5200/#drawHit.H.I.0) · [早一步](http://127.0.0.1:5200/#pinch.oldBreak.I.0) · [同一步](http://127.0.0.1:5200/#lastHit.H.I.0) |
| 密阵 | [纵列](http://127.0.0.1:5200/#packed.oldGap.I.0) · [友军余量](http://127.0.0.1:5200/#packed.thinGap.I.0) · [错列](http://127.0.0.1:5200/#shiftRow.H.I.0) · [加宽](http://127.0.0.1:5200/#lane.H.I.0) |
| 动作和综合表现 | [仅更换轨迹](http://127.0.0.1:5200/#trading.H.currentPose.0) · [五兵种](http://127.0.0.1:5200/#allFive.H.I.0) |

## 使用已验收包

在项目根目录运行。当前已有 5200 服务时直接用上方链接。重启时先确认该端口空闲，其他窗口使用中的端口保持不动。

```powershell
node combat-lab/converge/viewer.mjs .work/combat-final-1797681934208 5200
```

`viewer.mjs` 给显示资源独立指纹。首帧时间戳可能早于播放点击，按零增量处理，避免从开头播放时读取负下标。未改封存模拟或回放。使用 Node v26.14.0、本项目 Three.js 0.187.0、Playwright 和本机 Edge。复核私有包会校验各文件与 Node 版本。下列脚本仅写入新建的 `.work/combat-final-*`、`.experiments/closing-*`。不得将临时模拟或实验战报放进正式包。

## 从固定输入复验

保留本机七轮封存包 `.work/combat-balance-1797678582310`、第六轮快照及第七轮历史实验。封存脚本核对正式内核及变更范围，烘焙脚本按两个已核查资源指纹识别。共享文件继续变化时，用本轮已验收包或指定 `.work/combat-final-rig-1797681751192` 作采样源，单独核查新版本。新资产须重采，不覆盖旧表。

```powershell
function Invoke-JiangYiClosingNode {
    $lines = @(node @args)
    if ($LASTEXITCODE -ne 0) { throw "第八轮验证失败 $args" }
    return $lines[0]
}
$src = 'combat-lab/converge'
$rig = Invoke-JiangYiClosingNode "$src/freeze.mjs"
$bake = Invoke-JiangYiClosingNode "$src/bake.mjs" $rig
$lab = Invoke-JiangYiClosingNode "$src/pack.mjs" $rig $bake
$study = Join-Path $lab 'combat-lab/converge/study.mjs'
$checks = "$src/checks"
$paths = [ordered]@{}
foreach ($mode in 'probe','grid','hold','horse','small0','small1','small2','small3','small4','small5','mass0','mass1','mass2','mass3','mass4','mass5') {
    $paths[$mode] = Invoke-JiangYiClosingNode $study $mode
}
foreach ($n in 0..2) {
    $paths["controls$n"] = Invoke-JiangYiClosingNode "$checks/paired.mjs" $lab $paths["mass$n"] $paths["mass$($n + 3)"]
}
$paths['verify'] = Invoke-JiangYiClosingNode "$checks/verify.mjs" $lab
$paths['web'] = Invoke-JiangYiClosingNode "$checks/web.mjs" $lab
$paths['motion'] = Invoke-JiangYiClosingNode "$checks/motion.mjs" $lab $bake
$encounterInputs = @($paths['probe']) + @($paths.Keys | Where-Object { $_ -match '^(small|mass)' } | ForEach-Object { $paths[$_] })
$paths['encounters'] = Invoke-JiangYiClosingNode "$checks/encounters.mjs" $lab @encounterInputs
$paths['replay'] = Invoke-JiangYiClosingNode "$checks/replay.mjs" $lab $paths['small2'] $paths['mass0'] $paths['mass5']
$paths['timing'] = Invoke-JiangYiClosingNode "$checks/timing.mjs" $lab
$paths['pressure'] = Invoke-JiangYiClosingNode "$checks/pressure.mjs" $lab
$inputs = @($paths.Values)
node "$checks/summary.mjs" $lab @inputs
```

本轮实际分批并行运行判定组，计时在这些批次结束后先后独立执行。无须重新打包时直接把 `$lab` 和 `$bake` 分别指向上述最终目录及 `.experiments/closing-bake-1797681766748`。整局使用原始初始化和 2400 步上限。`small`、`mass` 按配对编号拆成六批，各有基础种子和一枚不同种子。`controls` 补百人基础组单项对照。`checks/summary.mjs` 要求同一构建、输入设计与相关脚本指纹，复核重复组合、旧 H、完整计时对局和网页截图。汇总 `files` 给出相对 `.experiments` 的全部原始路径和 SHA-256。
