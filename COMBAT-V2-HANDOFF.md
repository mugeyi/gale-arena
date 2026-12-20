# 《将弈》战斗判定 V2 最终交接

**后续变更**　当前主工程与新包只运行 V2，旧档隔离复算。请先看[现行运行与验收说明](COMBAT-V2-ONLY.md)。以下保留专项收口时的记录，其中双版本导入、旧分析器范围、包号和回退步骤只适用于当时的工作树。

**2026-12-20（本机时间）　用户确认专项正式收口，进入正式游戏体验阶段。** 保持第十轮 K 和第十一轮骑手盾面定位修正。未采用 L11、overlap11。体验阶段先记录可复现的问题，暂停调整判定、轨迹和兵种数值。其他专项的分工、进度与验收仍以[路线图](ROADMAP.md)为准。

[正式接入记录](combat-acceptance/INTEGRATION.md) · [验收索引](combat-acceptance/evidence.json) · [回退手册](combat-acceptance/ROLLBACK.md) · [启动与观战](README.md) · [策略开发包说明](KIT.md)

## 接手先看

- **新局**从主页面「对战配置」开局，确认阶段栏显示「战斗 V2」。双窗用 [wheel.html](wheel.html)。部分带锚点的历史战例刻意保留旧规则。开发服务默认端口 5173，其他窗口占用时另选空闲端口，不停止已有服务。
- **复现**先保存原始 JSON，再记种子、双方策略版本与阵营、两边编制、坡速、装备偏好、异常步号和单位 ID。画面问题另记浏览器、机位、播放速度及截图。主页面导出到已模拟的最新步，拖动回放后需另外注明观察步。
- **协作**先核对分支、HEAD、工作树和目标文件的当前差异。共享文件按具体函数合并。不要用实验场整文件、接入前副本或其他窗口的旧文件覆盖当前实现。发现问题按下表交给对应窗口，规则变更另行确认。

## 源码核对与窗口分工

| 窗口 | 使用的接口 | 需保留的边界 |
| --- | --- | --- |
| 主工程、对局入口 | [sim.js](sim.js) 的 `startBattle(seed, red, blue, counts, other, slopes)` 创建正式新局，`step(b)` 推进一步，`finish(b)` 跑到终局。新赛事取 [arena.currentCup](arena.js)。 | 低层 `init` 默认 V1，旧导出 `format`、`rules` 仍指向 cup/4 和 m4/3。[双窗](wheel.js)调用 `playExample`、`createTrack` 时显式传入 `current = true`。复制旧示例前先核对分派。 |
| 战斗判定 | [固定配置](combat-v2/settings.js)、[步兵近战](combat-v2/melee.js)、[命中复核](combat-v2/strike.js)、[骑乘与远程](combat-v2/field.js)、[箭路](combat-v2/arrows.js)。正式运行只依赖正式模块与已采样的数据。 | 20 Hz 固定步，每 10 步下令。统一移动后判定受击对象，再结算伤害、离鞍、死亡与赛果。保留方向承诺、接触窗、近战八段扫掠及同时命中顺序。实验场用于追溯，不能作为正式运行依赖。 |
| 人物动作、装备与武器 | [动作时间映射](combat-v2/phase.js)、[轨迹采样](combat-v2/paths.js)、[盾面与刃向](combat-v2/sweep.js)、[显示引导](combat-v2/movement.js)和 [company.js](company.js)。装备以 [WEAPONS-V4 开头的直剑修订](WEAPONS-V4.md#直剑修订与动作交接)为准。 | 刀盾兵和主帅使用双刃直剑。`art.js` 已适配轴向，直线取点，不重复旋转。正反刃都可切削，侧拍仍有折减。改握点、刃面、盾面、枪尖、弓箭离弦点或剪辑节奏时，交付修改前后同输入、同视角、同分数步的对照和资源指纹。显示修正后的挂点不得反写判定表。 |
| 马匹、骑手及换装 | [mounts.js](mounts.js)、[cavalry.js](cavalry.js)、[接触部位](combat-v2/space.js)。用 `mounted` 判断当前骑乘，`mount` 与 `owner` 保留人马关系，`kit` 表示已装备状态，`change` 表示过渡。 | 落马保留人员 ID 与原兵种。马身、马颈、骑手可共用同一人员编号，盾条须定位到骑手。种子 107 第 1402 步，56 号触及 40 号骑手盾条 0，原可达性复核为 `bind`，不能据盾面接触直接记一次伤害。见[故障样本](combat-lab/eleven/MOTION.md)。 |
| 画面、观战与双窗 | [view-motion.js](view-motion.js) 的 `stepView`、`seekView` 和 [wheel-frames.js](wheel-frames.js) 的 `screenRecording`。反馈按 `hit.t` 的分数步对齐。 | `b.notes` 每步重建，只供当步反馈与诊断。倒拖或跳播要重建动作历史，删除已经失效的格挡、让位等状态。避免每个渲染帧额外推进战斗或根据模型是否相交补伤害。 |
| 策略、联赛与开发包 | [策略接口](STRATEGY.md)保持 `gale-plan/5`，每方每轮 65,536 条静态表达式预算。通过 `observe` 取观测。[联赛](ARENA.md)按同种子、同编制换边，每组计分一次。 | `ready`、`wind`、`lane`、`run` 仅己方可读。内部动作轨迹、接触记录和对手记忆不进入策略。换边映射人员和箭的目标编号，离弦、起止位置的 x、z 反号，高度不变。不同规则成绩分开保存。 |
| 复盘、战后统计 | [replay.js](replay.js) 的 `archive(b)` 生成单场文件，`restore(file)` 返回重新计算的 `{ b, tape }`。联赛用 `tournament` 复算，`replayMatch` 重建指定方向。[debrief.js](debrief.js) 汇总伤害。 | `report(b)` 缺少完整复算输入。伤害事件的 `e[4]` 为对人伤害，`-mount` 的 `e[3]` 仍是骑手 ID，`e[4]` 为零，`e[7]` 才是对马伤害。有效伤害按对应剩余生命封顶。区分瞄准目标、首个命中对象和最终扣血对象。 |

## 文件兼容与复盘窗口特别提示

| 文件或工具 | 接收范围与用法 |
| --- | --- |
| 正式单场 v11 | `combatVersion: 2`、`movementVersion: 1`、`ruleset: 63`。使用本版导入、复算和续演。不能把 `trial` 或 `notes` 写入单场文件。 |
| 历史单场 v2–v10 | 使用原规则复算。v10 也可为 `ruleset: 63`，不能单凭此字段选择 V2。早期 v10 缺移动版本时，尚未触发的机制存在歧义，详见[续演记录](RESUME.md)。禁止补造版本标记。 |
| 新赛事 | `gale-cup/5` + `gale-plan/5` + `gale-m4/4`。[内置对照](cup-v2.json)已含 0、1 两队，[空赛程](cup-v2-small.json)用于追加作者策略。 |
| 旧赛事 | cup/4 + plan/5 + m4/3 沿用 V1。[cup-small.json](cup-small.json)、[cup-demo.json](cup-demo.json)、[mount-cup.json](mount-cup.json)仍为旧赛程。更早版本按原三项标识与原包复算。 |
| 独立包与部署 | `Gale-Strategy-Kit-v24-CombatV2-r1.zip` 解压时保留 `combat-v2/` 子目录。包内单局与赛事命令详见 [KIT.md](KIT.md)。网页还需 [server.js](server.js) 放行正式模块和现有模型路径。分发保留 ZIP、清单、内核指纹和运行时。 |

**正式网页可复算 v11，现有独立静态分析器仍限定旧版。** [单场校验](replay-analysis/single.js)只接收 v10、规则掩码 63，[赛事校验](replay-analysis/competition.js)只接收 cup/4、plan/5、m4/3。遇到新版输入被拒，先交还正式入口复算，保留原件与报错。不要改写版本号、删字段或放宽历史检查。

[S3 同版重建](replay-analysis/s3/identity.mjs)还核对历史内核的 16 个文件、运行时和指定原件。本轮按[原清单](m43-round1/manifest.json)逐文件比对，当前工作树的 `arena.js`、`replay.js`、`sim.js` 均有差异，单看当前 HEAD 也有 `replay.js` 差异。路线图所列 `2265c38` 的 16 个文件全部吻合。后续若获授权复核旧研究，复盘窗口可在隔离副本核对该基线与相应分析器、输入和运行时。切回 V1 只改变默认入口，无法恢复那套历史源码。

## 体验时如何定位问题

用[种子 17 完整战报](.experiments/formal-v2-playback-1797721887474/v11-2153.json)对照[第 475 步中途档](.experiments/formal-v2-playback-1797721887474/v11-475.json)和[判定样本](.experiments/formal-v2-playback-1797721887474/results.json)。铁壁推进对双翼奔袭，双方均衡、无坡速。以下三个时刻可帮助区分画面、事件与判定。

| 时刻 | 已记录事实 | 排查要点 |
| --- | --- | --- |
| 243 步，12.15 秒 | 46 号射手出现 `shoot/friend`，该步无其伤害事件。 | 友军可挡箭，不造成友伤。仅凭没有伤害事件不能推断其他箭的去向。 |
| 269 步，13.45 秒 | 39 号冲锋命中 94 号的坐骑，`charge-mount` 对人 0、对马 63。 | 骑手血条不变时先查马匹和事件第八项。 |
| 325 步，16.25 秒 | 80 号瞄准 7 号，箭被 6 号截获，事件记 6 号受伤 17。 | 复盘按实际受击者归账。飞行截获不等于地形挡箭，正式规则未启用地表截箭。 |

**建议反馈格式**　原件路径或文件名｜版本、包指纹与运行时｜种子、编制、策略、坡速｜阵营与单位 ID｜步号和操作顺序｜预期与实际｜同输入复现情况｜截图或事件。

1. 同一战报在直播、倒拖、双窗的状态一致，只有表现错位，先交动作或画面窗口。记录首次错位步，保留前后帧。
2. 同版复算失败、同输入结果变化、换边不一致、崩溃或重复扣血，保存原件并优先交主工程与判定窗口。先查版本、依赖和首次分歧，再决定是否回退。
3. 偶发超时、拒马少见、密阵受阻或兵种强弱观感，保留正常对照并区分策略选择与规则限制。专项收口后不据单场观感调参。

## 维护、回退与证据

- **既有实测**　[接入报告](combat-acceptance/INTEGRATION.md)记录了 140 场 K 对照、骑手盾面特例、九版旧档续演、实际 Edge 主战场与双窗、换边赛事、独立包及隔离回退。84 场百人对局中 6 场到期。普通混编拒马收益、跨设备性能和外部策略正式盲测仍有验证边界。
- **本轮新实测**　Windows、Node v26.14.0。只读执行 `node combat-acceptance/check.mjs`，核对 140 条既有对照和 89 个文件。用 `node --import ./replay-analysis/guard.mjs replay-analysis/cli.mjs inspect <原件路径>` 静态读取[旧单场](.experiments/formal-v2-compat-1797721887470/v10-475.json)、[旧赛事](.experiments/formal-v2-watch-fallback-1797722410650/cup.json)，均退出 0。上面的 v11 单场与[新赛事](.experiments/formal-v2-watch-cup-1797722407731/cup.json)分别在 `/version`、`/spec` 退出 2。另按清单对比了历史源码指纹。未运行 S3、战斗模拟、浏览器回归或构建。
- **推断与维护**　新版本被旧分析器拒绝时，优先排查工具支持范围。接入核验还固定了当时的页面、资源及六份根目录说明的字节。后续发现指纹变化，先依据[文件清单](.experiments/formal-v2-1797720867921/changes.json)区分文档、显示与模拟差异，保留原证据，为新修订单独留证。若获授权执行回归，按[验证入口和写入范围](ARCHITECTURE.md#验证入口和写入范围)选择隔离入口。
- **回退**　需要停用新局 V2 时按[回退手册](combat-acceptance/ROLLBACK.md)核对[唯一默认开关](combat-v2/version.js)，保留两套实现和原文件。刷新页面并重新启动相应任务。验证新局为 v10、旧 v11 仍可续演、新联赛为 cup/4。显式 cup/5 赛程仍走 V2，已分发的包不会随本机开关变化。本轮未执行切换。

交接基线为 `feature/m472-reconstruction` 的 `6f1bf2a35adb6b0f2d1f80cbca80493234eeac12` 加本地未提交改动。正式内核指纹为 `df55af76e6d9c74696bf1486389e523fb7338a5f6affa64329b27002c92c8b44`。本机 `.experiments/` 的原件与 ZIP 不随普通 Git 检出自动恢复。此次仅新增本文并在[设计决定](DECISIONS.md#竞技与复算)登记，未暂存、提交或推送。
