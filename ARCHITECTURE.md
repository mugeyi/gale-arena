# 《将弈》源码导览

按现行战斗 V2 源码整理，版本边界见[迁移说明](COMBAT-V2-ONLY.md)。本文解释数据如何流转、哪些文件会被写入。阶段状态和验收标准见 [ROADMAP.md](ROADMAP.md)，设计取舍见 [DECISIONS.md](DECISIONS.md)。

## 从入口找到同一场比赛

| 从哪里进入 | 调用路径与职责 |
| --- | --- |
| 网页 | [package.json](package.json) 的 `start` 启动 [server.js](server.js)，默认监听 `127.0.0.1:5173`。[index.html](index.html) 用 import map 加载本地 Three.js，入口为 [main.js](main.js)。[match-panel.js](match-panel.js) 处理编制、种子、策略、偏好和战报导入。 |
| 命令行单场 | [league.js](league.js) 给定种子时读取内置策略编号或 JSON 文件，调用 `startBattle → finish`。指定输出路径时写入单场战报。无参数会进入批量分支。 |
| 赛事 | [cup.js](cup.js) 和网页的 [cup-ui.js](cup-ui.js) → [cup-worker.js](cup-worker.js) 共用 [arena.js](arena.js)。网页把整赛计算和单场重建交给 Worker。 |

上述入口最终使用 [sim.js](sim.js)。新单局由 `startBattle` 使用[固定标识](combat-v2/version.js)。新赛事使用 `arena.currentCup`。低层 `init` 和演示也只创建 V2 对局。指定旧版本、旧掩码或旧模式会报错。`init` 创建对局对象 `b`，保存种子、双方策略、规则、记忆、编组、成员、在途箭、命令记录、事件与赛果。现行规则还维护坐骑。网页按播放进度调用固定步，命令行由 `finish` 循环调用 `step`。步进、报告、归档和赛事核对会检查对局标识。

## 从策略文件到成员命令

1. **校验。** 网页、单场 CLI 和赛事导入走 `arena.js` 的 `parsePlan`、`inspectPlan`，检查 UTF-8 JSON、普通 128 KiB、默认 planner 512 KiB、扩容 planner 2 MiB 限制和顶层字段，计算策略指纹。[作者工具](AUTHORING.md)在本地展开命名源码，使用同一校验器。共同的规则校验在 [orders.js](orders.js) 的 `validate`，`init` 也按所选规则校验。输入规范与示例见 [STRATEGY.md](STRATEGY.md)。
2. **观测。** `sim.js` 的 `orders` 在给任何一边写新令之前，先通过 `observe` 为双方各建一份视图，坐标按本方视角归一。双方能看到存活单位的公开状态。原命令等己方字段、各自记忆与对手内部决策隔离。
3. **解释。** [program.js](program.js) 的 `verifyProgram` 静态核算每方每轮 262,144 或 1,048,576 条加权指令预算。[tactics.js](tactics.js) 按本方存活成员上一拍保存的分组标签汇总信号。`execute` 写本方最多 64 格记忆，`executeUnit` 为每名存活成员顺序写最多 16 格个人记忆，`value` 解释表达式。局部查询和地形查询分别见 [local.js](local.js)、[terrain.js](terrain.js)。策略提交数据，不能注入脚本。
4. **算法。** [源码解析](strategy/syntax.js)只在作者侧使用，编译为有界数组。[planner.js](planner.js) 遍历两段程序，为每个分支取较贵路径并按最大循环次数计价。全军程序后运行 planner.team，单兵赋值后运行 planner.unit。普通数组由全军段写入。协同表另建当拍缓冲区，单兵程序只能向自身槽位发布，排阵选敌完成后统一提交。未写入的位置清零。each 只能读名册白名单字段，slot 由模拟器在本方快照上附加，使用原始队内编号。局部变量和选令结果每拍重建。
5. **分组。** `orders.js` 的 `decide` 读取上一轮反馈，依次处理规则。order 将本人的候选范围缩到一条，再按兵种、机动状态、条件等筛选尚未分配的成员，名额不足时按优先级选人。`orders` 首项与普通匹配、单令共用首轮。余下候选按轮分组，只用剩余名额和未领令者，不重复计入同一成员。主帅也在分配范围内。动态列数和间距在规则内只算一次。混合步骑先共享名额，再分列计算阵位与反馈。按名册首个成员的顺序处理命令组，按排位顺序选敌，同一候选池与登记档内优先满足 `prefer`，只有显式指定 `targetLimit` 的成员登记目标，分配表每拍每方重建。全部命令确定后统一提交 `assign`。`cmd.group` 保留原规则下标，分列时另有 `column`，不能把步行列编号当成 `prev`。
6. **落令。** 多排步行转向、连续回正及显式 `wheel` 的分支在 `decide`。定点守位并队由 `sim.js` 调用 `retainRanks` 尝试保留可匹配阵位。随后生成成员 `cmd`、双方 `groups` 并追加 `decisions`。`feedback` 返回的 `arrived` 只要求至少 75% 的成员距各自阵位小于 1.2 米。逐人归位需另查位置与命令。

## 一个模拟步内的顺序

现行 `sim.js` 以 20 Hz 推进。先取存活名单，步进前的 `tick` 为 10 的倍数时决策，再递增步号。因此第 0 步的决策在第 1 步执行，每半秒一次。

1. **状态与方向选择。** 更新阵列条件、起身与换装，分别计算主动移动或倒地滑移。坡速开启时使用地形查询。
   在 `move` 内选择方向时，现行规则下远离敌人的步行 `move` 命令满足条件时先调用 [bypass.js](bypass.js)。它按成员、原组和目标跟踪连续进展，结合累计路程、净位移和近期避让判断往复，尝试临时路点。原目标保留。需要绕行但没有临时路点时，使用局部 `detour` 避让。
2. **位移与实速。** 统一应用位移后由 `separate` 处理碰撞分离，再从实际位置差计算速度、路程、受阻和骑乘推进。`jam` 统计意图速度大于 1 m/s、实速小于 0.48 m/s 的连续步数，往复时可能为零。
3. **命中与结束。** V2 按[固定配置](combat-v2/settings.js)依次处理承诺方向、[近战扫掠](combat-v2/melee.js)、[骑乘接战](combat-v2/field.js)和[飞行截获](combat-v2/arrows.js)。[conditions.js](conditions.js) 计算成阵、实际速度、近战基础值和箭的瞄准点。现行规则按同一移动后状态确定命中对象，汇总扣血后处理离鞍、死亡和胜负。单帅死亡当步负，同步双亡平，2,400 步仍双帅存活则超时平。末步死亡优先。

### 装备和人马

[cavalry.js](cavalry.js) 的 `updateLoadout` 结合命令偏好、接敌状态和动作占用处理换装。`kit` 表示已装备状态，`change` 记录过渡，`profile` 选择当前参数。偏好不能让装备瞬时切换。

[mounts.js](mounts.js) 用 `attach` 关联成员和独立坐骑，[接触判定](combat-v2/contact.js)和[箭路](combat-v2/arrows.js)给出受击部位，`sim.js` 按部位分别结算人马。失马时 `unseat` 中断未完成动作，生还者保留本人 ID、原兵种、伤势及已完成的装备选择。倒地期间仍可受令和受击，执行 `slide`，不能主动移动或攻击。`recover` 起身后按步行状态执行命令。策略可用 `mobility`、`unhorsed`、`rising` 等区分成员，不需要新增兵种或额外决策轮。

## 单场、内存回放与赛事文件

**单场文件。** [replay.js](replay.js) 的 `archive` 组合版本、输入和 `sim.report`。双方均适合旧容量时使用 v11，仅需 v6 容量或计费时使用 v12 与 `gale-plan/6` 标记。需要 v7 战术扩展且未启用 planner 时使用 v13 与 `gale-plan/7`。任一方使用 planner 时增加 `tables[阵营][声明序号][格号]`。普通算法写 v14 与 `gale-plan/8`，使用 `planner.coordination` 时写 v15 与 `gale-plan/9`。扩容写 v16 与 `gale-plan/10`，任一方启用 `planner.feedback` 优先写 v17 与 `gale-plan/11`。数组纳入报告、换边、回放和从头复算。`tactics[阵营][原兵种][原序号]` 保存 tag 和个人寄存器，未启用的一方为 null。存活名单、失马和编列变动不改变地址。战术状态进入单场哈希、换边核验和回放检查点。七种格式从开局声明 `combatVersion: 2` 和 `movementVersion: 1`。`rankTurns` 依据策略中的转向规则初始化，`rankMerge`、`rankReturn`、`bypass` 记录相应机制的使用。机制尚未触发时也能确定续演规则。

`restore` 检查格式、版本与标记，从输入重新 `startBattle`，逐步复算到文件时刻，检查标记并逐字段比较报告，包含有序事件。返回重建的 `{ b, tape }`，未结束时可以继续推进。v10 等旧档只在[隔离环境](history/isolated.mjs)复算。旧中途文件可能无法区分机制未启用和导出时尚未触发，复算到导出点一致也不能保证后续等同未中断运行。详见 [RESUME.md](RESUME.md)。

**内存回放。** `recording` 每 20 步保存可变状态检查点及事件、决策长度。`seek` 从附近检查点重演。主界面导出取 `tape.last`，拖动时间轴不等于文件导入。[view-motion.js](view-motion.js) 的 `stepView` 默认调用模拟步，`seekView` 重建动作衔接。[world.js](world.js) 与 [art.js](art.js) 负责三维场景、角色和镜头，[analysis.js](analysis.js) 展示战术回放。显示帧率不决定下令轮次或伤害。

**主战场声音。** [main.js](main.js) 仅在连续播放的每个固定步后调用 [声音采集](audio/cues.js)，读取当步事件、在途箭和临时动作记录。绘制后由 [audio.js](audio.js) 按可见动作时间、镜头和跟拍对象选择声音。行军曲、交战曲与山风分别记录播放位置，跳转清掉旧声音，配乐从最近五秒的可见战况判断。四路音量保存在浏览器本地，播放状态和声音不进入模拟、存档或开发包。详见[配乐与音效](audio/README.md)。

**赛事。** [arena.js](arena.js) 的 `prepare` 展开参赛者组合、编制和种子。`pair` 跑两场同条件换边，`mirror` 核对赛果、成员、坐骑等状态，映射编号后按同一步事件多重集比较。每组记录两场的状态和事件哈希，取正向场的 [summary](debrief.js) 汇总数据，`standings` 按组计分一次。换边核对与同一输入复算时的有序事件比较口径不同。

`tournament` 对导入赛事重新计算并比较规范化后的完整结果。`replayMatch` 按指定组和方向重建单场，核对状态哈希后归档。新赛为 `gale-cup/11`、`gale-plan/11`、`gale-m4/4`。V2 的 cup/5 配 plan/5、cup/6 配 plan/6、cup/7 配 plan/7、cup/8 配 plan/8、cup/9 配 plan/9、cup/10 配 plan/10 保留原成本和预算复算。旧版 `gale-cup/4`、`gale-plan/5`、`gale-m4/3` 的组合不能单独证明内核相同。赛事未记录单场移动版本，策略指纹只覆盖程序和规则。旧赛事使用原生成包复算，新实验固定内核或包指纹、运行时及输入条件。详见 [ARENA.md](ARENA.md)。

**双窗。** [wheel.html](wheel.html) → [wheel.js](wheel.js) 展示 A、B 分别对同一固定对手的比赛。[compare-setup.js](compare-setup.js) 校验配置并用 `sessionStorage` 暂存，[compare-track.js](compare-track.js) 从实际命令与装备生成观察记录并核对换边。双窗共享观察时间，比赛状态各自独立。

## v33 接敌诊断

[模拟](sim.js)在转向与近距预判后记录未起手的首个条件。[接敌分析](strategy/contact.js)用步前距敌帅距离按单位整理跨拍窗口。正式引擎不读取试验阈值。[隔离接敌试验](v33-checks/trial.mjs)仅在新目录的模拟副本更改移动令，未进入开发包。

## v32 个人战果

[归因器](combat-v2/credit.js)在 sim.step 批量扣血前读取当步攻击事件，按目标、人马、来源分组并分配实际扣血。credit 数组按全局 ID 保存未消费的区间。orders 仅向启用方的个人快照复制读数，下令后清零。静态校验区分本人、候选、名册与全军权限。[复盘工具](strategy/insights.js)用同一分配函数从事件独立恢复份额。普通与扩展数值循环共用快速路径，跟踪走参考解释器。

## v31 离线执行诊断

[命令行](strategy/cli.js)调用[自测缓存校验](strategy/evaluate.js)定位失败，按需通过[跟踪器](strategy/trace.js)向[离线统计](strategy/insights.js)提交每步事件与选择器命中的行。统计不写入战斗或正式存档。[源码编译](strategy/syntax.js)将连续条件转为嵌套条件，[提示](strategy/diagnose.js)不参与准入。

## v30 容量和计算

[准入上限](plan-limits.js)按每方声明选择。数组、循环次数、候补长度、文件和计算预算分别校验。`columnStride` 仅对超过 512 条规则的输入采用 2048 偏移。[数值循环](numeric-loop.js)在扩容方本次决策内将已验证的循环组合为固定操作，复用原数值运算、地形和舍入。各人进入时重新读取本地量，退出写回已赋值的量。带跟踪或不支持的循环走原解释器，不生成可执行源码。两条路径共享计费器。

[搜索样例](strategy/searches.js)生成源码。[耗时测量](strategy/profile.js)只在本机自测时读取时间并与跟踪路径对照。[专项实验](v30-checks/README.md)仅写新目录。四倍计算和战斗原型的副本不进入 [开发包](KIT.md)。

## v29 战术库与协同

[战术库](strategy/tactics.js)在源码侧展开依赖。作者可将展开结果另存为普通 `gale-source/2` 文本。[重复计算优化](strategy/cache.js)只在源码显式启用时运行，在变量分配后核对原作用域，把规则之间重复且与候选无关的限幅结果提取到相应段末，再用正式计费器复核。[成本分析](strategy/diagnose.js)按共享、全军、单兵、协同、规则和选敌六项归总。使用方法和版本边界见 [V29.md](V29.md)。

## v28 作者自测与诊断

[作者入口](strategy.js) 先验运行时，再载入 [CLI](strategy/cli.js)。[输入与身份](strategy/session.js) 分开保存原字节及编译后的参赛策略。[开发评测](strategy/evaluate.js) 把每个对手和地形拆成一个原生赛程，[工作线程](strategy/workers.js) 调用 `arena.pair`，主线程按组写临时文件并在同一目录改名。恢复时先核对环境、原稿、清单及已存组，按赛程顺序生成原生赛事。自测缓存不承担正式复算职责。

[多人跟踪](strategy/trace.js) 将成员 ID 到诊断记录的 Map 传给 `step`。同一方共享全军快照与规划器统计，选令、候选池和移动记录分别归入个人。`step` 返回后、下一步清空 `b.notes` 前提取动作原因，按射手、起手和释放计划步关联飞箭。未追踪时无额外状态写入，存档、观测和计费边界不变。

## 交付包与文件边界

- [build-kit.ps1](build-kit.ps1) 在 `.work/kit-*` 暂存，调用 [kit-manifest.mjs](kit-manifest.mjs)，在根目录生成带版本的 ZIP，拒绝覆盖同名包。当前分发为 `Gale-Strategy-Kit-v37-CombatV2-r1.zip`，只含命令行所需模块与配套资料，使用方法见 [KIT.md](KIT.md)。[source-inputs.js](source-inputs.js) 从 `cup.js`、`league.js`、`sim.js` 递归收集本地相对模块，按路径和内容 SHA-256 计算 `engine`。计算生成的导入路径需要显式补入口。打包时将模块树原样置于 engine/，模块内的相对路径保持不变。根入口调用同一 launch。清单 files 记录运行文件，resources 记录文档和示例，doctor --resources 校验两组。研究和赛事扩展各有独立 SHA256.json，扩展不参与内核和续跑身份。ZIP 哈希和内核指纹用途不同。
- 根目录是现行实现。`baseline-v*/` 与 [封存内核](mounts-v24/kit/) 用于对应版本的复核。无版本后缀的 `Gale-Strategy-Kit.zip` 是历史包。根目录的 `*-before.json`、`*-results.json`、`*-web.json` 及 [mounts-v24](mounts-v24/) 中的验收数据可能是回归输入。不得将这些文件当作临时缓存覆盖。
- `.work/` 存放隔离副本。`.experiments/` 存放实验结果与断点，例如 [mount-study.js](mount-study.js)、[mount-balance.js](mount-balance.js)、[ride-parity.js](ride-parity.js) 及 [wheel-trial.js](wheel-trial.js) 的 v24 输出。共享的 `studyInputs` 纳入 `replay.js`，`studyKey` 纳入 Node 版本、上下文和依赖哈希。旧结果要按入口检查指纹。忽略规则见 [.gitignore](.gitignore)，字节与 LFS 规则见 [.gitattributes](.gitattributes)。

## v37 战果归因

[跟踪器](strategy/trace.js)选择开启 [outcomes](strategy/outcomes.js) 与 [pressure](strategy/pressure.js)。在每步执行前记录生命和近帅距离，步末按发射记录、接触顺序和 creditStep 归因，下一决策前读取已结算的个人反馈。

## v36 多人派令

strategy/syntax.js 解析 first，compiler.js 进行拆组和准入，origins.js 记录位置。signals.js 只在离线追踪时复制决策前状态，逐表做清零对照。详见 [V36](V36.md)。

## v35 作者实验

[compare.js](strategy/compare.js) 将清单相对路径解析为冻结原件，按候选、每 15 个对手、每 64 枚种子切片。[evaluate.js](strategy/evaluate.js) 对每个分片生成普通自测目录。先核验运行环境、原件和编译结果，再核验分组校验和与双向指纹结构。跨实验复制还要双方字节、编译指纹及条件一致，只复用已有的完整组。比较按对手 ID、编制、地形、种子配对，默认只读结果。覆盖抽样另经 trace 和同向复算。report 重新检查分片，不以旧汇总文件判定当前完整性。

experiment.json、original-*、batch-* 与 comparison.json 写在指定实验目录。通过 GALE_SEED_DIR 显式开启用种记录后，命令会在该目录按请求新增 JSON。测试数据、用种和正式比赛输入分开保管。[V35 指南](V35.md)说明清单、断点和自测限制。

## 验证入口和写入范围

以下按 [package.json](package.json) 和脚本静态整理，不代表执行或授权。[audit-run.mjs](audit-run.mjs) 按 Git 文件清单复制工作树中的相关文件，在 `.work/` 的独立子目录中执行并清理。直接调用子脚本会绕过这层隔离。

| 入口 | 检查对象与可能写入的位置 |
| --- | --- |
| `npm.cmd run test:v37` | [V37](v37-checks/test.mjs) 在 .work 下新建目录，核对射击、战果、近帅和回放。 |
| `npm.cmd run test:v36` | [V36](v36-checks/test.mjs) 使用 .work 下新目录，核对编译、命令、协同和来源。 |
| `npm.cmd run test:v35` | [V35](v35-checks/test.mjs) 使用 .work 下新建目录，核对比较、暂停、缓存、诊断和用种。大样本 `npm.cmd run test:v35:bench -- .work/新目录` 需要本机 V34 完整包和 V35 三包，分别跑 552 组。 |
| `node --import ./replay-analysis/guard.mjs replay-analysis/verify.mjs` | [静态分析器](replay-analysis/README.md)专用 S0–S2 检查，读取五份固定输入，不启动战斗或复算。默认仅输出到终端。追加未存在的目录参数时，全部通过后才写入新证据。保留 `evidence/` 与 `evidence-fix/` 原件。 |
| `npm.cmd test`、`npm.cmd run test:core` | 在副本运行 `coreChecks`，覆盖模拟、策略、赛事、动作、人马与自选对照。 |
| `npm.cmd run test:m42` | [现行移动和续演](combat-movement.mjs)对照切换前 V2 的 8 个终局指纹，覆盖 46 条中途续演路径。 |
| `npm.cmd run test:browser`、`test:browser:duo`、`test:browser:cup` | 用本机 Edge 与回环临时端口检查主战场、演示页、双窗和联赛。各自在 `.experiments/` 新建结果目录。 |
| `npm.cmd run test:audio` | [主战场声音检查](audio/check.mjs) 用本机 Edge 和回环端口检查音频解码、输出信号、音量、暂停、慢放、跳转和终局战报。在 `.experiments/formal-v2-audio-*/` 新建结果与音量面板截图。 |
| `npm.cmd run history:verify -- 路径.json` | 在唯一的 `.work/verify-old-*` 目录从固定 Git 提交还原旧内核，校验指纹后只复算旧文件。完成即清理。 |
| `npm.cmd run test:legacy`、`test:legacy:m42` | 同一旧版环境中的原 13 项核心检查和原 5 项移动检查。转向检查用本机 Edge，旧验收文件只在副本写入。 |
| `npm.cmd run test:history`、`npm.cmd run mount-kit` | 分别核对封存数据与旧开发包。在副本校验封存文件，取 `m42-accepted` 中四个实验脚本。前者含 [mount-check.js](mount-check.js) 等历史检查，后者运行 [mount-kit.js](mount-kit.js)。需保留标签、历史输入和相应媒体实体。 |
| `npm.cmd run test:reference`、`test:evidence` | 前者读取本机冻结样本，在 `.experiments/` 新建基准与播放记录。后者在 `.work/` 的独立临时目录用 `1a219db` 源码核对[迁移证据](combat-checks/evidence.json)和 v5 自审，随后在 P2 启动前留存的 v25 副本核验[P0、P1 证据](strategy-checks/evidence.json)，再用 P3 前保留的 v26 快照核对 [P2 证据](p2-checks/evidence.json)，最后从 `f5af681` 恢复原始源码[隔离核对](v28-checks/previous.mjs) [P3 证据](p3-checks/evidence.json)。随后用 v28 原包和 `1b02b51` 的校验器[核对 v28 证据](v29-checks/previous.mjs)。再用 v29 原包和 `059654f` 的校验器[核对 v29 证据](v30-checks/previous.mjs)。需保留本地实验结果和各版 ZIP。 |
| `npm.cmd run test:inputs` | [inputs-check.mjs](inputs-check.mjs) 在 `.work/` 副本内修改依赖、构造实验断点并检查失效，结束清理。 |
| `npm.cmd run test:planner` | [算法测试](p3-checks/test.mjs)在内存逐格核对搜索和分配，检查容量、换边、复算和静态读取。只写终端。`node p3-checks/compatibility.mjs` 验证本地 v25 和 v26 留档，并跨版本比较 v11 至 v13 文件。 |
| `npm.cmd run test:tactics` | [P2 检查](p2-checks/test.mjs)在内存验证编组、快照、分火、动态队形、换边和战报，不改写证据。 |
| `npm.cmd run test:strategy` | [专项检查](strategy-checks/test.mjs)在内存运行编译、边界、混编、换边和复算，输出到终端。 |
| `npm.cmd run test:v33`、`npm.cmd run test:v33 -- --kit`、`node v33-checks/trial.mjs` | [v33 验收](v33-checks/README.md)仅在 .experiments/v33-* 新目录保存跟踪、隔离试验和旧包副本，保留 V32 与 V33 ZIP。 |
| `npm.cmd run test:v32`、`npm.cmd run test:v32 -- --kit`、`node v32-checks/performance.mjs` | [v32 专项](v32-checks/README.md)仅写新的 .experiments/v32-* 目录。性能对照需保留 V31 ZIP。 |
| `npm.cmd run test:v31`、`npm.cmd run test:v31 -- --kit` | [v31 专项](v31-checks/test.mjs)仅在新的 `.experiments/v31-*` 写入合成输入、试验缓存和记录。后者解压 V31 原包。 |
| `npm.cmd run test:v30`、`npm.cmd run test:v30 -- --kit` | [v30 专项](v30-checks/test.mjs)在新的 `.experiments/v30-*` 中校验准入、跟踪、六编制、旧包和终局复算。要保留 v29 原包。`node v30-checks/verify.mjs` 只读核对交付记录，`--local` 还核对 ZIP、截图和本机产物。 |
| `npm.cmd run test:v29:crosscheck`、`node v29-checks/field.mjs` | 前者仅在内存对照候补和预算。后者在 `.experiments/v29-field-*` 下新建副本，检查两方向改瞄及非零协同表的恢复。在 v29 环境中，`node v29-checks/verify.mjs` 只读核对已记录的证据。 |
| `npm.cmd run test:v29`、`npm.cmd run test:v29 -- --kit` | [v29 专项](v29-checks/test.mjs)在全新 `.experiments/coordination-v29-*` 中展开模块、对照规则、验证续跑、复算与换边。后者使用实际 ZIP。保留本地 v28 原包可同时验证旧输入。 |
| `npm.cmd run test:v28`、`npm.cmd run test:v28 -- --kit` | [v28 专项检查](v28-checks/test.mjs) 在新建的 `.experiments/author-v28-*` 中写自测记录、损坏副本和结果。后者从当前 ZIP 解包运行。 |
| `npm.cmd run test:v34` | [专项检查](v34-checks/test.mjs)在 .work/v34-* 解压、模拟删改、复算并写 evidence.json。加 `-- --extras` 检查两份扩展。 |
| `npm.cmd run test:kit` | [kit-check.mjs](kit-check.mjs) 读取已生成的现行 ZIP，在系统临时目录解包，核对清单、示例、单场、赛事和续演，结束清理。 |
| 单独运行 CLI | `cup.js check` 检查策略，`verify` 复算赛事，`run` 和 `replay` 独占创建指定输出。`league.js` 单局独占创建指定输出，批量分支可写 `.experiments/`。直接跑网页验收也可能写入历史目录，例如 [compare-browser.js](compare-browser.js) 会写入 `mounts-v24/compare/`。 |
