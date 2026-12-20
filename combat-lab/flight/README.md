# 第六轮 · 弓箭与骑战实验场

[打开双画面](http://127.0.0.1:5196/)　·　[本轮报告](ROUND-6.md)　·　[给动作窗口的建议](MOTION.md)　·　[第五轮步兵基准](../fit/ROUND-5.md)

两侧从相同部署各自运行。左组 F 为第五轮，右组 G 为第六轮，A 为原始正式底本。场景快捷键会自动选择合适的对照。地址末尾依次是场景、左组、右组、换边标志。

| 要看什么 | 推荐对照 |
|---|---|
| 近距离友军遮挡和越过友军 | [挡箭](http://127.0.0.1:5196/#screen.F.G.0) · [让开](http://127.0.0.1:5196/#offlane.F.G.0) · [长箭高弧](http://127.0.0.1:5196/#arcHigh.F.G.0) |
| 遮挡与射后移动 | [前敌截箭](http://127.0.0.1:5196/#cover.F.G.0) · [射手阵亡](http://127.0.0.1:5196/#posthumous.F.G.0) · [定瞄后横移](http://127.0.0.1:5196/#shift.freeAim.G.0) |
| 受击、撤射、换装 | [满弓受击](http://127.0.0.1:5196/#hurt.flinch.G.0) · [改令取消](http://127.0.0.1:5196/#abort.F.G.0) · [步弓大剑](http://127.0.0.1:5196/#great.F.G.0) |
| 马背上的射界 | [接近正后方](http://127.0.0.1:5196/#rideRear.freeSeat.G.0) · [正侧角](http://127.0.0.1:5196/#rideLeft.seatAngle.G.0) · [负侧角](http://127.0.0.1:5196/#rideRight.seatAngle.G.0) |
| 两种骑枪 | [夹枪](http://127.0.0.1:5196/#charge.F.G.0) · [主动刺](http://127.0.0.1:5196/#pell.rawAim.G.0) · [同向追击](http://127.0.0.1:5196/#chase.F.G.0) · [前敌挡枪](http://127.0.0.1:5196/#beyond.F.G.0) |
| 拒马先后手与后排 | [原握位与前送](http://127.0.0.1:5196/#checked.wait.G.0) · [稳阵时间](http://127.0.0.1:5196/#earlyWall.noSet.G.0) · [立即接敌](http://127.0.0.1:5196/#depthRide.oldPike.G.0) · [稳阵后出枪](http://127.0.0.1:5196/#depthSet.oldPike.G.0) |
| 骑剑与马颈 | [枪骑拔剑](http://127.0.0.1:5196/#sabre.rawAim.G.0) · [弓骑对持盾者](http://127.0.0.1:5196/#riderBlade.borrow.G.0) · [弓骑对无盾者](http://127.0.0.1:5196/#horseSword.native.G.0) |
| 人马分别受伤 | [马倒人起](http://127.0.0.1:5196/#unseat.F.G.0) · [人亡马离](http://127.0.0.1:5196/#looseHorse.F.G.0) · [对冲后换剑](http://127.0.0.1:5196/#rideThrough.F.G.0) · [五兵种混战](http://127.0.0.1:5196/#battle.F.G.0) |

点交手记录跳到事件或接触。空格控制播放，左右键微调 1/16 步，按 Shift 加方向键走整步。人物与坐骑在整步末扣血。马后第一项为骑手编号，第二项为马的剩余生命。顶部生命合计只含人员。金线表示试验箭路或有效武器段，灰线是枪杆，红点是接触处。虚线只用于回放。画面仍用原动作，举盾、前送和校向可能存在偏差。查阅[全部试验分组](options.js)。

## 启动与复验

若服务已退出，从项目根目录运行下列命令。端口冲突时用 `0` 申请新端口，无需停掉其他窗口。

```powershell
node .work/combat-flight-1797676714755/combat-lab/trial/server.mjs 5196
```

从封存底本重建及执行测试。使用项目现有依赖、Node v26.14.0 和本机 Edge。生成器校验第五轮包、旧结果与离线轨迹，创建新的私有副本。为保护同时工作的其他窗口，以下命令只新增目录。不要在共享的 `combat-lab/trial` 下直接运行上一轮脚本。

```powershell
$source = node combat-lab/flight/bake.mjs
if ($LASTEXITCODE -ne 0) { throw '离线采样失败' }
$copy = node combat-lab/flight/pack.mjs (Join-Path $source[0] 'tracks.json')
if ($LASTEXITCODE -ne 0) { throw '底本或轨迹校验失败' }
$lab = Join-Path $copy 'combat-lab/flight'
$record = node (Join-Path $lab 'check.mjs')
if ($LASTEXITCODE -ne 0) { throw '模拟检查失败' }
$poses = node (Join-Path $lab 'measure.mjs')
if ($LASTEXITCODE -ne 0) { throw '动作采样失败' }
$web = node (Join-Path $lab 'web.mjs')
if ($LASTEXITCODE -ne 0) { throw '网页检查失败' }
node (Join-Path $lab 'report.mjs') $record[0] $poses[0] $web[0]
```

已有本机封存轨迹时可直接用 `node combat-lab/flight/pack.mjs`。包以 `trial.json` 清单为准。Git 提交无法单独恢复未提交的模型、动作和旧实验文件。网页导出 `field-trial/6` 只供离线核对，不接入正式回放。
