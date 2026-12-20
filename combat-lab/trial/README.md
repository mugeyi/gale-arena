# 将弈 · 第四轮独立战斗实验场

[打开两组对照](http://127.0.0.1:5192/)　·　[规则、证据和建议](ROUND-4.md)　·　[第三轮技术原型](../infantry/ROUND-3.md)

第四轮只在独立副本中改变步兵近战。一个输入分别运行两次，各自决定命中、伤亡、后续站位和目标。选中同一交手后两边同步播放。前两轮实验页面及正式服务器各自独立。

## 建议先看这几段

| 入口 | 先看什么 |
|---|---|
| [横穿枪线](http://127.0.0.1:5192/#crossPike.turn.V.0) | 第 8 步两边仍对准原目标，第 9 步朝向分开。到第 11 步一边追中，另一边落空。 |
| [持盾与出剑](http://127.0.0.1:5192/#trading.open.V.0) | 保持相同动作与时序，只切换扇区盾和动态盾。 |
| [近距出枪](http://127.0.0.1:5192/#short.long.V.0) 和 [后退](http://127.0.0.1:5192/#retire.long.V.0) | 比较短握在敌人停留和退出时的相反结果。 |
| [两列迎面接近](http://127.0.0.1:5192/#lineFight.V.predict.0) | 比较起手距离和上一整步速度推算的距离，观察第 17 步。 |
| [准备时间](http://127.0.0.1:5192/#front.fast.slow.0) | 调到 0.1 倍，从起点比较同一武器的准备和最后三步。 |
| [列间接敌](http://127.0.0.1:5192/#lines.A.V.0) | 选阵列视角和全员记录，看双排友军阻挡及长时间后的差异。 |

- 地址片段依次为场景、左组、右组、是否换边。换边同时旋转战场和交换命令。两边的编号均为各自模拟中的实际编号。
- 空格播放或暂停，方向键微调 1/16 步，Shift 加方向键走一整步。拖动图像旋转视角，滚轮缩放，归位恢复预设。时间轴按步显示，每步 50 ms。
- 点击判定记录可查看步内第一次接触，点生命差异跳到整步扣血。上方是含主将的总生命，画面中是观察对象的个人生命。单次显示的伤害是事件值，可能超过临终剩余生命。
- 金线是攻击者当前的简化武器，灰线为杆，青色横线是受击者盾面，地面虚线为承诺朝向。圆点标出接触位置，经过阻挡也可有接触点。比较时请同时打开模型轨迹。长刺收枪、短握和抬盾仍缺对应的实际姿势。
- 导出得到 `infantry-trial/4` JSON，包含输入、版本、两条记录、当前观察点与结果摘要。实验状态不能写为正式战报。页面没有上传或写入接口。

## 本机启动与复验

在项目根目录使用 PowerShell、现有项目依赖和 Node v26.14.0。先打开已有地址即可。若进程已退出，可启动已验收的同一份副本。端口占用时将最后一个参数改为 `0`，使用控制台给出的地址。

```powershell
node .work/combat-trial-1797672417519/combat-lab/trial/server.mjs 5192
```

下列命令只在新建的 `.work/combat-trial-*` 和 `.experiments/trial-*` 下写入。无须运行正式构建、比赛、旧验收或改写第三轮结果。浏览器复测使用本机无头 Edge 与项目的 Playwright。

```powershell
$copy = node combat-lab/trial/pack.mjs .work/combat-infantry-1797670574428 .experiments/infantry-check-1797670613351
if ($LASTEXITCODE -ne 0) { throw '副本生成失败' }
$lab = Join-Path $copy 'combat-lab/trial'
$checks = node (Join-Path $lab 'check.mjs')
if ($LASTEXITCODE -ne 0) { throw '模拟检查失败' }
$poses = node (Join-Path $lab 'calibrate.mjs')
if ($LASTEXITCODE -ne 0) { throw '姿态检查失败' }
$web = node (Join-Path $lab 'browser.mjs')
if ($LASTEXITCODE -ne 0) { throw '浏览器检查失败' }
node (Join-Path $lab 'summary.mjs') $checks[0] $poses[0] $web[0]
```

`pack.mjs` 的两个路径参数可省略，默认值即上列第三轮目录。重建需要封存目录、`lab.json`、其中列出的文件及 `tracks.json`、`results.json`。文件不在时须从相同存档恢复，单独检出 HEAD 无法恢复未提交资源。生成器核对第三轮文件散列和轨迹散列，复制时校验插入位置唯一，所有新文件拒绝重写。共享工作树不会被替换。`trial.json` 记录打包时的工作树、原始文件与实验文件指纹。运行入口应从副本调用，源码目录不含生成的 `keys.js` 和 `rig.mjs`。

## 查数据

| 文件 | 用法 |
|---|---|
| [汇总](../../.experiments/trial-summary-1797672474211/summary.json) | `comparisons.V.all` 为组合规则统计，`reserved` 为新增的 24 组探针。`byCase` 的末步生命只统计参战常规兵，排除两名远处主将。 |
| [战斗记录](../../.experiments/trial-checks-1797672422907/cases.json) | `cases.场景.branches.组名` 含起手、承诺、接触、取消、事件、末步生命、报告散列及相对 A 的首次差异。`pairs` 表示各组相对 V 的首次差异，−1 表示在当前截点前未发现该项差异。 |
| [姿态测量](../../.experiments/trial-pose-1797672450531/poses.json) | `calibration` 为标准轨迹插值误差，`timing` 为三档准备时间，`witness` 为实际情境下的挂点与判定点。距离误差单位为毫米。 |
| [页面复核](../../.experiments/trial-web-1797672456988/browser.json) | `checks` 为页面导出与 Node 重新计算的核对，`shots` 为同目录截图的散列。 |
| [实验包清单](../../.work/combat-trial-1797672417519/trial.json) | 对照 `original-sim.js` 和私有 `sim.js`，其生成过程在 [pack.mjs](pack.mjs)。浏览器只获取指定的 74 项资源与公开版本清单。 |

结果文件按运行分开存放，性能时间、截图、打包时的工作树状态和运行目录名随环境变化。核对战斗结果请使用每组的 `hash`、`events` 和 `notes`。
