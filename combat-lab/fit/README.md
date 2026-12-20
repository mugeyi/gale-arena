# 第五轮 · 近战武器与空间

[双画面实验场](http://127.0.0.1:5194/)　·　[本轮结论](ROUND-5.md)　·　[动作交接建议](MOTION.md)　·　[第四轮基准](../trial/ROUND-4.md)

## 推荐观察顺序

| 场景 | 观察方法 |
|---|---|
| [短握校准](http://127.0.0.1:5194/#short.V.F.0) | 将右组停在第 10.112 步附近。绿点表示以当前后手为锚的建议握点，紫色虚线表示后手以后的枪尾和前手需移动的方向。下方显示前手需移多少、判定枪尖与原模型相差多少。 |
| [后排挡住枪尾](http://127.0.0.1:5194/#tail.noTail.F.0) | 俯视，比较同一枪法有无后手以后的枪杆。再看[后排让开](http://127.0.0.1:5194/#sideRoom.noTail.F.0)。 |
| [错列让枪](http://127.0.0.1:5194/#offset.withoutSpace.F.0) | 两边都检查枪尾。右组在起手前试了两条路线，比较 07 和 09 的通道。 |
| [盾面独立承力](http://127.0.0.1:5194/#shieldTip.V.F.0) | 同样能碰到盾。观察第 11 步双方生命与交手记录，再看[较近的接盾](http://127.0.0.1:5194/#level.V.F.0)。 |
| [密阵换动作](http://127.0.0.1:5194/#twoSides.withoutSpace.F.0) | 左组直接盾击。右组检查路线后改用紧凑出剑。再看[前敌挡路](http://127.0.0.1:5194/#fence.V.F.0)和[密集双排](http://127.0.0.1:5194/#lines.withoutSpace.F.0)。 |
| [从静止接枪](http://127.0.0.1:5194/#ranks.early.F.0) | 第 4 步复测一次，之后固定握位。对比[两军本来就在接近](http://127.0.0.1:5194/#lineFight.V.F.0)。 |
| [直剑刃向](http://127.0.0.1:5194/#trading.V.F.0) | 点击右上角“刃向标定”，切换正刃、反刃、侧拍和尖刺。标定球是独立诊断。主画面中点击记录看对战的实际接触。 |

A 沿用封存的现行规则，V 是第四轮组合，F 是第五轮组合。其余选项见[试验分组](options.js)。每组从同一输入独立运行。地址片段的四项依次是场景、左组、右组和换边标记。操作沿用[第四轮说明](../trial/README.md)。按空格播放或暂停，左右键每次移动 1/16 步，Shift 加方向键走一整步。生命在整步末更新。导出为 `infantry-trial/5`，只供实验复核。

## 启动已验收的版本

服务已启动时直接打开页面。若本机进程已经退出，在项目根目录运行下列命令。端口冲突时使用参数 `0` 自动分配新端口。

```powershell
node .work/combat-fit-1797674648234/combat-lab/trial/server.mjs 5194
```

## 从封存底本独立复验

使用项目当前的 Node v26.14.0 与已有依赖，网页复核需要本机 Edge。所有命令从项目根目录执行。生成器校验上一轮的文件集合、版本、轨迹和结果，在 `.work/combat-fit-*` 新建副本。副本保留第四轮的目录入口，`fit` 源码与 `trial` 内的实验接口共同构成第五轮。直接在原 `combat-lab/trial` 下运行会进入错误的版本。

```powershell
$copy = node combat-lab/fit/pack.mjs .work/combat-trial-1797672417519 .experiments/trial-checks-1797672422907/cases.json
if ($LASTEXITCODE -ne 0) { throw '封存底本校验失败' }
$trial = Join-Path $copy 'combat-lab/trial'
$fit = Join-Path $copy 'combat-lab/fit'
$checks = node (Join-Path $trial 'check.mjs')
if ($LASTEXITCODE -ne 0) { throw '模拟检查失败' }
$motion = node (Join-Path $fit 'measure.mjs')
if ($LASTEXITCODE -ne 0) { throw '姿态和刃向复测失败' }
$web = node (Join-Path $trial 'browser.mjs')
if ($LASTEXITCODE -ne 0) { throw '网页核对失败' }
node (Join-Path $fit 'summary.mjs') $checks[0] $motion[0] $web[0]
```

每一步只写独立的 `.experiments/fit-*` 新目录。结果以 `trial.json` 的实验包散列为身份，汇总时另验网页文件和截图。单独检出 Git 提交不能恢复当时所有未提交的模型与动作。

[生成器](pack.mjs) 和 [页面接入](page.mjs) 只处理已核验的私有副本，定位片段必须唯一。[动作选择](lanes.js)、[几何](shape.js)、[接触](actions.js) 和 [刃向](edge.js) 均不读取渲染器、墙钟或未来战斗状态。[测量](measure.mjs) 在战斗结束后另行读取骨架和高密度轨迹。[专项目标核对](verify.mjs) 与[汇总](summary.mjs) 用于对照旧结果、检查几何约束及固定实际站位后复算未选路线。
