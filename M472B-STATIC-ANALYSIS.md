# 《将弈》原 M4.7.2b 第一轮 · 静态战报分析工程验证

**静态修正待复核**　[第 9 节](#fix-review)记录本次改前与改后结果及输出兼容范围。第 1–8 节和原证据保留初交时点的口径。当前分析器输出为 `replay-static/1.1`。

2026-12-15 · **功能分支交付，等待独立评审**。正式 main 尚未合入分析器。[使用说明](replay-analysis/README.md) · [实际查询](replay-analysis/evidence/samples.md) · [对应 JSON](replay-analysis/evidence/samples.json) · [核验账本](replay-analysis/evidence/verification.json)

## 1. 基线、交付与结论

原始正式基线 [9df0a13](https://github.com/mugeyi/gale-arena/commit/9df0a13483613716ec225be0009d8b2e02b72d86)。正式 [5fabe4a](https://github.com/mugeyi/gale-arena/commit/5fabe4af807deebc910bb189d78cc66ee459526c) 只改 ROADMAP、DECISIONS，登记设计结项和有限授权。其后在 feature/m472-replay-analysis 新增本报告、下表所列文件，并更新分支路线图。未更改[技术设计原稿](M472-REPLAY-DESIGN.md)。

**本轮新实测**只涉及静态读取、索引、导出与检查。40 项专用检查通过。单场记录已经能说明哪一拍谁在什么列、哪些成员重新分配、伤害落在哪个实体、何时剩下主帅。组记录没有历次个人控制向量，不能据此判断逐人是否执行成功。下文战斗数字来自既有原件。本轮初始化、推进、恢复、比赛复算、新增比赛均为零。

## 2. 工具结构与证据层次

下列文件均在 [replay-analysis/](replay-analysis/) 中。无第三方依赖。服务端和浏览器可复用纯数据部分，本轮只验证 Node。

| 文件 | 职责及边界 |
|---|---|
| [index.js](replay-analysis/index.js)、[facts.js](replay-analysis/facts.js) | 字节身份、版本、结构错误、事实字典、过滤及私有索引。对外返回拷贝，不保留调用者对象 |
| [competition.js](replay-analysis/competition.js) | L0 组、方向、原向摘要、参赛表、基础计分和过滤。没有重跑入口 |
| [single.js](replay-analysis/single.js) | L1 名册、保存点、主帅事件与资源，按局整合 L2、L3，导出保存态及在途箭 |
| [groups.js](replay-analysis/groups.js) | L2 列及规则层继承、成员历拍分配和去向 |
| [events.js](replay-analysis/events.js) | L3 事件和成员索引、人马伤害、离鞍快照、基础资源变化 |
| [format.js](replay-analysis/format.js)、[cli.mjs](replay-analysis/cli.mjs) | 同源 Markdown 和 JSON，读取本地文件，排他新建输出 |
| [guard.mjs](replay-analysis/guard.mjs)、[verify.mjs](replay-analysis/verify.mjs) | 专用加载白名单和验收入口，五份原件的预置字节哈希及合成断言 |
| [README.md](replay-analysis/README.md)、[evidence/](replay-analysis/evidence/) | PowerShell 使用方法、verification.json、samples.md、samples.json 和 [rejections.json](replay-analysis/evidence/rejections.json) |

**身份及来源**　每份输出带 replay-static/1 的分析版本、原件摘要、字节数、视图参数、披露范围、静态核对项及未复算声明。L4 由 source.sha256、原件内指针和来源清单定位。query 结果不嵌入机器绝对路径、当前时间和完整计划。对象入口的摘要只指重新编码结果。计划 ID 沿用 [arena.js](arena.js#L69) 的 program 和 rules 规范编码，不能还原作者原稿字节。内核、包指纹及运行环境未在输入中得到认证。

| 范围 | 原字段 | 派生与缺测 |
|---|---|---|
| S0 赛事 | /spec、/players、/rows、/table，行内 /sides 与 /hashes | 赛事批次用原件哈希。行号构成组键，再附方向编号。正向记录计分一次，反向只知映射和戳。核赛程、策略内容 ID、3/1/0、名次、人员伤害与射击命中、冲击总计。未独立核每个装备细项或证明戳内容 |
| S1 单场 | /plans 仅导身份，/units、/mounts、/arrows、/memory、/result 为保存步。/decisions 及 /events 保留此前历史 | 保存方向未必知道赛事行。初态、未完、终局分开。无移动声明保留历史歧义，不补字段。旧版只支持同结构 v10，其他规则或版本拒绝 |
| S2 计算 | 同原件键下关联名册、列、事件、生命池 | 公式在 export.dictionary，直接值见 direct、raw 或原件指针。保留双精度，不从显示舍入值反推原值 |
| S3/S4/S5 | 本轮没有重建或步内读点 | 逐人历次命令、执行对象及真实几何未采。意图、净战术收益未知。未写新模拟字段 |

时钟为 20 Hz。字典保留 P/D/G/I/R/M/K/X，只有可据源码定位的阶段才写入。G 先取旧姿态和新目标，随后才定个人令。t+1 是最早执行步。R 装备、起身，K 发射，X 命中事件写入及同步结算，均按原数组下标保留。中途保存不外推。筛选窗含首尾，按原拍或事件步筛选，存档态、相邻拍和生命前缀另标。事件索引复用类型、步号、角色、原指针等桶，成员有个人列表。全局名册及编号仅限原件，跨编制无依据不配人。

**缺测**　数值零直接保留，未发生、无适用对象、未触发、无资格、未采集、旧版不支持、退出、未知及核验失败在 facts.quality 分开。未触发与无资格需要明确判断证据，不由无事件推断。未知事件保留原数组并警告，不猜归属，若生命账因此失配则拒绝详细报告。解析错误不回显策略正文。内部资料限制与质量独立，即使仅有行为轨迹也可能泄露对手，不满足正式盲测披露要求。

## 3. 编组与个人历史

[组原记录](sim.js#L258)含顺序 ids、整组几何、反馈、模式和可能重复的限额。列键为 t/team/column，规则层按该队策略下标合并主列和 detached 列。成员由局内 id 连续追踪，另保留 team、idx、k、j、mount 与 owner。失马不换人。规则层对同一名额只计一次。原顺序保留在 direct.ids，另存排序集合。成员分配不依赖内置名称或寄存器。

- 相邻拍按真实交集连边。多条出口为拆分，多条入口为合并。同列号全换人有槽位对照但没有继承边。重新出现不越过空拍连线。成员记录区分初拍、留任、改派、改列、未获令与死亡。死亡发生在末拍之后仍可查死亡事件，不能造出下一拍。
- 旧列生还数除旧人数得存活率，留在同列者除旧列生还数得留任率，新人除当前列人数得新增占比。首拍无旧列，零分母不适用。规则层另算。centerDelta 包括换人影响。原 width 是 z 跨度，arrived 是组级阈值，engaged 可由任一成员接触或蓄势产生，见 [feedback](orders.js#L486)。没有单一完整度分。
- unit 的 saved 是存档末态。阵亡者可能留下生前最后一令，绝不复制到以前的获配历史。射出时指定者、命中者、坐骑 owner 和生命承受者分别记录。未逐箭断言命中对应哪次发射。

## 4. 事件、伤害与主帅节点

按 [sim 命中与结束](sim.js#L745)、[人马退出](mounts.js#L36)、[装备](cavalry.js#L131)解释。fire 只证明射出。strike、cut、checked、charge、brace、arrow 及其格挡和坐骑通道按实际类型拆解。draw、ready、kit-cancel、mount-down、mount-loose、unseated、on-foot、death、end 分开。装备取消不能证明攻击取消。

事件数组下标 4 是人伤，7 是马伤，事件 raw 已经是该通道的记录量。[人伤](debrief.js#L139)及[马伤](mount-summary.js#L38)均按原序逐实体扣至零，保留命中数、原伤、实际损失与过量。使用记录内 capacity，无该字段的步行角色采用 [v10 初值](sim.js#L50)。核全体末存生命、死亡步、离场及恢复引用。另给研究值 proportional，按同一步同一承伤实体的原伤占比分摊该步实际总损失。顺序份额和比例份额不相互覆盖。两者均不能单独认定唯一击杀者。任何子窗口都先在整段事件上分配再过滤。

主帅首次人伤和马伤分别取原事件，按普通兵 death 记录人数变化与首次清零。余时为 (2400−步号)/20 秒。双亡、超时及单帅阵亡沿用原件，不改判。资源变化没有预设护卫、追杀或胜因。

## 5. 五份原件与实际输出

[分析器输出节选](replay-analysis/evidence/samples.md)与[机器可读资料](replay-analysis/evidence/samples.json)取自同一查询。以下只核对指定旧记录。

| 输入 | 直接读取或静态推导 | 限制 |
|---|---|---|
| [旧 v24 样例](mounts-v24/sample.json) | 3 人、12 计分组。第 0 行均衡、种子 17，0 对 1，右胜 929 步。原向人伤 3109/4403 | [旧依赖差异](M47-DESIGN.md#L45)有记录。相同三元组不认证当前内核。未模拟核戳 |
| [3/9 OO](m43-round1/main/late-3-9-4-OO.json) | t=1760 左帅 49 在列 1，attack，目标均值 (13.7685195, −6.6611194)。2076 右胜 | 不从组目标推定个人历史目标 |
| [3/9 DD](m43-round1/main/late-3-9-4-DD.json) | 同拍同人列 2，hold，均值 (−7, −3)。右侧普通兵在 /events/1384 的 2214 步清零，余 9.3 秒，2400 超时 | 没有证明当时可追上对方主帅 |
| [GP/P1](m43-round3/trace/A-GP-73024193-P1-v10.json) | /decisions/26/groups/1 为 t=260 列 3，18–21 号 hold，engaged，凝聚 0.98271，到位/接战/受阻 1/1/0。/events/75 为 262 步 88 冲击 18，人伤 34 | 261 步逐人成阵及保护效果未取 |
| [四弓 RL](m43-round3/trace/B-O1-73024193-RL-v10.json) | /events/582、584、585 在 540、542、542 步记录 32、34、35 命中 50，各 9。t=550 的列 3 包括 32–35，attack 最早 551 执行 | 先前命中不能归给后发放行令 |

## 6. 离鞍动作快照专项

OO 的 /events/231–233 为 [327,"cut-mount",86,46,0,null,null,18]、[327,"mount-down",46]、[327,"unseated",46]。原伤 18，剩余可扣 7，过量 11。46 号在 357 步恢复步战，524 步阵亡。

| 原件 /mounts/10 | 静态判读 |
|---|---|
| owner 46，exit 327 | 与骑手和退出事件对应 |
| gesture.animEnd 332，pre 6，aim 86 | 候选起手 332−6+1=327，预定结束晚于离鞍，possiblyPending |
| charge false，buckler true，level 0，prevLevel 0 | 直接姿态，不代表已经冲击或格挡 |
| look −1.474837，oldLook −1.4734013 | 离鞍快照角度，不能单独证明攻击完成 |

[起手](sim.js#L624)先定 wind 和 aim，冲击还可能改 wind，再同时写 animEnd=t+wind−1 和 pre=wind。[移动取消](sim.js#L473)会置 −100，[到期](sim.js#L745)无论成功与否都可能留下旧 aim 与动画字段。伤亡后执行 [unseat](mounts.js#L36)，先保存手势再清 wind，存活离鞍者再清 animEnd 和 aim。后续本人末态可以完全不同。此例个人末存 aim 为 92。

只在对应赋值关系适用、快照存在、时间正且起手不晚于退出、目标身份合理时给条件推导。预定结束早于退出标 past，等于退出标 due，晚于退出标 possiblyPending。−100 为哨兵，不从残留 aim 推起手。缺字段标未知，非法目标或时间标 invalid。即使推得起手步，也不知完整的历史指令、每次目标更新、成功释放或独立伤害贡献。该静态线索可减少部分离鞍窗口的额外取证，无法覆盖未离鞍者或所有动作取消。

## 7. 验收、隔离和成本

Windows x64、Node v26.14.0。工程根目录，当前 PowerShell 进程清空 NODE_OPTIONS。证据输出目录必须首次创建。复查直接使用最后一条，不覆盖仓库证据。

```powershell
$env:NODE_OPTIONS=''
node --import ./replay-analysis/guard.mjs replay-analysis/verify.mjs replay-analysis/evidence
node --import ./replay-analysis/guard.mjs replay-analysis/verify.mjs
```

- 初次 37 项中 2 项发现只给 from 且超过保存步时未标记超界。修复后通过，增加 3 项检查。最终 40 项通过、0 项失败。[日志](replay-analysis/evidence/verification.json)含清单、前后 SHA-256、计时、全导出摘要和实际加载模块。生成证据时 PowerShell 的 Select-Object -First 提前截流导致外层状态异常，四个证据文件均已写出。随后不截流完整执行返回 0，五个导出摘要逐一相同。
- [专用检查](replay-analysis/verify.mjs)用独立预期、原件数组和人工片段核对。合成覆盖同号换人、部分调派、拆并、共享名额、阵亡和改派并发、无令、重现、首拍、零分母、初态及中途、双亡、失效手势、未知事件、同伤与过量、损坏拒收。仅引用现有嵌入计划，不生成新策略，不输出合成比赛。真实 GP 提供非内置结构。查空窗、闭区间、退出、缺测和禁止虚构个人令。
- 五份输入读取前先核固定 SHA-256，后核字节不变。核对象序列化前后、原数组顺序、交错查询、改变返回副本后再取、重新打开及完整导出逐字一致。两种输出走相同查询，固定样例另核原始字段。拒写输入及已有文件，错误案例见 [rejections](replay-analysis/evidence/rejections.json)。
- guard 在入口解析前安装 registerHooks，仅放行列举的本目录模块和 Node 内建依赖。测试用白名单外 node:url 核拒绝，另查工具源码的禁用调用。正式模块不在加载清单，分析器没有子进程、网络或动态求值路径。零初始化依据为依赖隔离和源码检查，没有向内核插入计数器。此白名单服务受控核查，不能代替对任意第三方代码的安全沙箱。

| 文件 | 原字节 | 读入及建索引 ms | 完整导出 ms | 紧凑 JSON 字节 | 计分组或决策拍 / 列 / 事件 |
|---|---:|---:|---:|---:|---|
| 样例 | 39,074 | 4.83 | 0.71 | 45,047 | 12 组 |
| OO | 528,298 | 33.70 | 61.82 | 6,255,812 | 208 / 1929 / 1333 |
| DD | 553,418 | 21.76 | 78.60 | 6,576,039 | 240 / 2058 / 1386 |
| GP | 265,878 | 9.57 | 29.88 | 2,906,469 | 64 / 762 / 630 |
| RL | 340,240 | 11.65 | 35.94 | 3,938,140 | 115 / 1047 / 1094 |

单次记录，读入包含文件读取、解析、校验和索引。导出包括拷贝和内存序列化，不含落盘。耗时仅在验证日志，不参与规范输出比较。完整导出为便于复核而保留多种视图，明显大于原档。建议优先按局、窗和成员查阅，仅保存必要片段。未测浏览器、游戏性能或长期内存，不设重建性能门槛。

## 8. 缺口与下一轮建议

1. 当前可核实人员流动和事件先后。组中心、凝聚度、到位、接战及最后命令容易误导。不能从它们推断真实共同成员位移、护卫效果或机会成本。
2. 历拍记忆、连续命令、个人位置速度和打击前姿态等须等同版 S3。临时执行对象、被覆盖的动作及取消原因仍可能需要 S4。本轮没有验证 transit 属性还原。静态分析无法证明战报未经伪造，也不校验策略表达式或完整赛事复算。
3. 对前轮设计的补充是 gesture 可能留下条件性起手证据。控制字段一致也不保证执行上下文一致。队友改派、生命、装备、处于旧动作中均需另列。本轮未发现需要推翻分层方案的证据。
4. 原件键、相位、列和成员键可以承接后续命令史。尚需建立同版依赖身份、窗口覆盖、动作关联和完整前缀校验。整场导出体积提示应按需生成详细层，避免在每个字段重复存档。
5. 建议第二轮另审少量已有、能确认生成依赖的单场，先验证同向顺序读取、开关等价、保存步一致和镜像，再决定是否有无法由外围取得的核心事实。不预批内核观察、实际场次、预算、盲测披露或界面。第三轮及其他阶段均未启动。

<a id="fix-review"></a>

## 9. 第一轮静态修正与补充验收

2026-12-15，`feature/m472-replay-analysis` 从 `b31b8a669403e39e2b130af23fdbdd2c26bafb57` 修正。正式 main 保持 `5fabe4af807deebc910bb189d78cc66ee459526c`。范围限 S0–S2。下列战斗记录来自已有文件，新增实测只针对分析器。等待用户及独立评审。

### 9.1 改前复现与改后复查

同一份[静态探针](replay-analysis/review-probe.mjs)在修改分析器前和修正后分别执行。仅在内存深拷贝上构造矛盾，另手写零步中途片段。对照 [before.json](replay-analysis/evidence-fix/before.json) 和 [after.json](replay-analysis/evidence-fix/after.json)。错误路径以输入原件根为基准，事件及成员下标从零开始。

| 输入与操作 | 初交版实测 | 修正版实测 |
| --- | --- | --- |
| DD 80 号，伤害不变，将 /events/1384 和 dead 一起推迟到 2215 | 接受 | 拒收 /units/80/dead，/events/1383 首次归零 2214，death 和 dead 均为 2215 |
| OO 46 号，单独将 /events/231 的致命马伤提前到 326 | 接受 | 拒收 /mounts/10/dead，首次归零 326，mount-down 和 dead 仍为 327 |
| GP/P1，t=260 的 0 队列 3 额外置 blocked=1 | 接受 | 拒收 /decisions/26/groups/1/blocked。原件到位与接战均为 1，状态 engaged，继续接受 |
| 中途保存步 0，查人物 0 的 1–2 步 | 已提示未采集，但双向伤害为零，离鞍为 none | observed 为空值，统计和离鞍均为 notCollected |
| OO 终局 2076，查 2077–2080 事件 | 提示已退出，hits 仍为全零 | 完全超界，hits 与计数均为 exited |
| OO 查 2076–2078 的 fire | 无匹配与超界提示并列，汇总未标实际区间 | partial，仅 2076 被覆盖，该步无匹配。2077–2078 已超出终局 |
| OO 46 号只查 327 步 | 无背景，identity 含 hp=0 和 dead=524 | 固定身份不带生命和死期，保存态明确标 2076。只引用 320 拍列 5 为窗口外背景，3 条事件、0 条窗内成员决策 |

### 9.2 源码核对与输出边界

- [sim.js](sim.js#L815) 先合并同步伤害，再处理离鞍和死亡。[mounts.js](mounts.js#L57) 区分活马离场、倒马与骑手是否生还。[events.js](replay-analysis/events.js) 按人、马两个独立生命池记首次耗尽步和事件指针，核对存档生命、dead、对应事件、exit、loose、fall、up 和绑定状态。退出不能早于相应伤害，落马须先有同一步倒马。活马随骑手死亡离场，人马同亡不产生生还落马，失马后人员可继续存活。同步多击和过量伤害保留，指针仅定位原序账面归零，不判定唯一致死者。在途箭可晚于射手死亡命中。没有重建弹道或推导确切起身所需时长。
- [orders.js](orders.js#L494) 与 [sim.js](sim.js#L263) 支持的静态约束已在 [groups.js](replay-analysis/groups.js) 核对。受阻与到位、接战分别互斥，接战优先，其次受阻，随后仅 move 或 hold 可报 arrived，余下为 moving。未依据组摘要反推个人速度、位置或战术成败。
- [single.js](replay-analysis/single.js) 和 [index.js](replay-analysis/index.js) 在返回事实前分开请求范围和实际统计范围。观测到零、无匹配、部分覆盖、中途越界、赛后越界和无适用对象分别验证。闭区间内的成员计数为事件数加成员决策行数。G 拍 t 最早在 t+1 生效。窗口起点前的最近一拍单列为 context，保留指针和是否获令，不跳过未获令拍，死亡当步仍可读前拍，之后标明退出。初态和完全超界不补旧令。
- **既有实测与边界**　OO 46 号在 /decisions/32/groups/5 获配列 5，327 步倒马并生还，330 拍分列 37 最早可在 331 步执行，357 步起身，524 步阵亡。人员在 327 步的完整状态没有快照。保存步残余命令、首次归零等资料只属于保存前缀，不能倒填。此前五份正常案例的原始记录和原断言均保留。
- **兼容**　[字段说明](replay-analysis/README.md#如何读取局部窗口)列明分析器输出变化。原调用方需从 saved.unit 读取保存态，并先检查 coverage.extent 和 observed，再消费计数或伤害。空数组不能独自证明未发生。JSON 与 API 同源，Markdown 摘录相同范围、背景及缺测原因。正式 v10 与赛事文件、旧版移动解释及原始证据均未改动。

### 9.3 本轮静态执行与成本

项目根目录，Windows x64，Node v26.14.0。探针命令分别用于改前和改后。检查先不写盘，再使用全新目录，随后不带目录重复核对。旧 evidence 目录未作为输出。

```powershell
$env:NODE_OPTIONS=''
Get-Content -Raw -Encoding UTF8 replay-analysis/review-probe.mjs | node --import ./replay-analysis/guard.mjs --input-type=module
node --import ./replay-analysis/guard.mjs replay-analysis/verify.mjs
node --import ./replay-analysis/guard.mjs replay-analysis/verify.mjs replay-analysis/evidence-fix/checks
$lines=node --import ./replay-analysis/guard.mjs replay-analysis/verify.mjs
$rr=$lines -join "`n" | ConvertFrom-Json
$r=Get-Content -Encoding UTF8 -Raw replay-analysis/evidence-fix/checks/verification.json | ConvertFrom-Json
if(($r.stats.exportSHA256 -join '/') -ne ($rr.stats.exportSHA256 -join '/')){throw 'export mismatch'}
```

[验证账本](replay-analysis/evidence-fix/checks/verification.json)记录原 40 项、新增 15 项共 55 项通过，失败 0。18 份[查询样例](replay-analysis/evidence-fix/checks/samples.json)逐例核对 CLI JSON、[Markdown](replay-analysis/evidence-fix/checks/samples.md) 与 API。另见[拒收路径](replay-analysis/evidence-fix/checks/rejections.json)。五份输入前后 SHA-256 与固定值一致，原事件与编组顺序未变。重复打开、交错查询、修改返回拷贝后再查均一致。两次最终全导出 SHA-256 逐份相同。新旧分析器输出结构不同，不要求跨分析器版本字节相同。

| 输入 | 读入与索引 ms | 拷贝与序列化 ms | 全导出字节 |
| --- | ---: | ---: | ---: |
| sample | 4.56 | 0.69 | 45,345 |
| OO | 33.96 | 65.22 | 6,262,747 |
| DD | 19.21 | 57.65 | 6,582,948 |
| GP/P1 | 11.96 | 22.13 | 2,914,720 |
| RL | 13.80 | 35.10 | 3,945,446 |

计时取写出账本那一次的内存操作，不含导出文件落盘，不代表游戏性能。随后去掉空事件列表的 Markdown 空标题，再次执行无目录检查并比对导出摘要。用相同加载器的标准输入入口逐例对照 18 份 JSON 与重新查询结果，仅重新排版本次 samples.md。

[加载器](replay-analysis/guard.mjs)白名单未扩展，实际模块清单见探针与账本。白名单外模块拒载检查通过。只运行静态入口，未加载游戏、策略执行器或战报恢复模块，新增战斗初始化 0、复算 0。未运行项目回归、联赛、历史实验、浏览器或确定性重建。静态一致性不证明文件真实性、每次执行或因果收益，未覆盖其他生成环境及 S3 以上能力。
