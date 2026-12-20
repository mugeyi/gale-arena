# 第七轮 · 合战实验场

[打开实验场](http://127.0.0.1:5198/)　·　[研究与验收报告](ROUND-7.md)　·　[动作交接](MOTION.md)　·　[完整统计](../../.experiments/balance-summary-1797679168374/summary.json)

左、右使用同一输入单独推演。G 是第六轮，H 是第七轮候选，A 和 F 对应正式底本和第五轮。按钮会选择适合问题的对照，也可手工切换[规则分组](options.js)。网址末尾依次为场景、左组、右组、是否换边。页面包含本轮短场景与历史实验。整局数据另见[统计文件](../../.experiments/balance-summary-1797679168374/summary.json)。

| 重点 | 推荐场景 |
|---|---|
| 弓箭 | [12 m 越阵](http://127.0.0.1:5198/#loftLine.G.H.0) · [友军让开](http://127.0.0.1:5198/#archGap.G.H.0) · [5 m 仍受阻](http://127.0.0.1:5198/#shortAlly.G.H.0) · [临时起跑](http://127.0.0.1:5198/#slantBow.linear.H.0) · [突然刹停](http://127.0.0.1:5198/#stopBow.linear.H.0) |
| 射界与集火 | [阵前改射](http://127.0.0.1:5198/#battle.tunnel.H.0) · [八弓齐射](http://127.0.0.1:5198/#lowVolley.pile.H.0) · [指定兵种](http://127.0.0.1:5198/#focusOrder.pile.H.0) · [明确点杀弱者](http://127.0.0.1:5198/#weakOrder.pile.H.0) |
| 打断 | [拉弓受击](http://127.0.0.1:5198/#drawHit.steady.H.0) · [同一步离弦](http://127.0.0.1:5198/#lastHit.steady.H.0) · [盾挡轻伤](http://127.0.0.1:5198/#softHit.brittle.H.0) · [锁向前](http://127.0.0.1:5198/#earlyHeavy.steady.H.0) · [锁向后](http://127.0.0.1:5198/#lateHeavy.brittle.H.0) · [同时命中](http://127.0.0.1:5198/#bothHeavy.G.H.0) |
| 阵型 | [前后重叠](http://127.0.0.1:5198/#packed.fullRest.H.0) · [错开半格](http://127.0.0.1:5198/#shiftRow.fullRest.H.0) · [加宽错列](http://127.0.0.1:5198/#lane.fullRest.H.0) · [盾后齐射](http://127.0.0.1:5198/#bowRank.flatArc.H.0) |
| 骑兵 | [正面冲锋](http://127.0.0.1:5198/#lineCav.lightRide.H.0) · [侧向盾墙](http://127.0.0.1:5198/#flankCav.lightRide.H.0) · [短程起步](http://127.0.0.1:5198/#rushCav.G.H.0) · [稳阵拒马](http://127.0.0.1:5198/#braceCav.G.H.0) |
| 综合 | [复现第六轮混战](http://127.0.0.1:5198/#battle.G.H.0) · [直列合战](http://127.0.0.1:5198/#allFive.G.H.0) · [侧翼接战](http://127.0.0.1:5198/#wingFive.G.H.0) |

按空格播放，左右键微调 1/16 步，按 Shift 加方向键走整步。点击交手记录或人员生命曲线跳转。战斗收支默认统计全程，可切换队伍或只算到当前步。分队时伤害按造成方，阵亡和倒马按损失方。齐射峰值按同一个 10 步区间、同一目标的离弦数计算。首伤含人和马，损血 25% 只计人员。接触按小数步显示，伤害按步末统计。导出用于独立复核。

## 启动与复验

从项目根目录执行。服务已退出时，可直接启动本次封存的只读版本。端口冲突时将 5198 换为 0，让系统分配端口。

```powershell
node .work/combat-balance-1797678582310/combat-lab/trial/server.mjs 5198
```

以下为本轮使用的 Node 入口，按顺序复跑即可得到新的独占目录。需要 Node v26.14.0、项目内依赖、本机 Edge、第六轮封存包和对应结果。本轮未提交，单靠 Git 不能重建全部资源。原始证据见[报告](ROUND-7.md)。

```powershell
function Invoke-JiangYiBalanceNode {
    $outLines = @(& node @args)
    if ($LASTEXITCODE -ne 0) { throw "实验命令失败 $args" }
    return $outLines[0]
}
$lab = Invoke-JiangYiBalanceNode combat-lab/balance/pack.mjs
$study = Join-Path $lab 'combat-lab/balance/study.mjs'
$checks = 'combat-lab/balance/checks'
$probe = Invoke-JiangYiBalanceNode $study probe
$grid = Invoke-JiangYiBalanceNode $study grid
$hold = Invoke-JiangYiBalanceNode $study hold
$native = Invoke-JiangYiBalanceNode $study native
$mass = Invoke-JiangYiBalanceNode $study mass
$controls = Invoke-JiangYiBalanceNode "$checks/paired.mjs" $lab controls $native
$more = Invoke-JiangYiBalanceNode "$checks/paired.mjs" $lab more $mass
$verified = Invoke-JiangYiBalanceNode "$checks/verify.mjs" $lab
$poses = Invoke-JiangYiBalanceNode "$checks/motion.mjs" $lab
$web = Invoke-JiangYiBalanceNode "$checks/web.mjs" $lab
$timing = Invoke-JiangYiBalanceNode "$checks/timing.mjs" $lab
$windows = Invoke-JiangYiBalanceNode "$checks/encounters.mjs" $lab $native $mass $more $probe
node "$checks/summarize.mjs" $lab $probe $grid $hold $native $mass $controls $more $verified $poses $web $timing $windows
```

性能入口宜单独计时。所有测试使用新目录，私有包会校验文件哈希，偏差会直接报错。请勿用历史正式验收目录作为输出。

### 动作窗口并行更新后的独立复测

若工作树仍为交接中记录的长枪资源，可执行 `node combat-lab/balance/visual/check.mjs .work/combat-balance-1797678582310`。脚本检查内核、资源差异和适配入口，另建只供姿态观察的副本。若资源继续变化，请按[追加记录](../../.experiments/balance-visual-1797679560490/comparison.json)中的 `source` 和 `diff` 区分版本。该步骤不影响上述验收和 5198 版本。
