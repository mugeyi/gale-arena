# 《将弈》AI 策略开发工具

以下示例在主工程根目录用 Node.js 24.2 或更新版本运行。V36 独立包的路径与命令见包内 TOOLS.md，参阅[快速开始](KIT.md)。离线编写、编译、诊断和复盘均不需要第三方依赖。网页和比赛只读取[正式策略 JSON](STRATEGY.md)，编写时可选用命名源码。两种方式共用同一个校验器和战斗 V2 内核。

**v33**　[接敌窗口与拦截预判](V33.md)支持 `trace`、`review` 的 `--radius` 参数，独立包示例位于 `examples/intercept.source.json`。

**v32**　[上拍个人战果与性能诊断](V32.md)支持 `planner.feedback` 和 `profile 策略 full`。参赛接口为 gale-plan/11。

**v31**　[命令追踪与失败定位](V31.md)提供 `failures`、`--explain`、静态提示及源码 `else if`。旧自测目录请保留原工具复算。

**v30**　[扩容与搜索样例](V30.md)提供路径搜索、多人竞标和轨迹预测三份可编辑源码。用 `sample` 生成、`build` 编译、`check` 检查剩余预算、`profile` 测量两方同策略的下令步耗时及存档字节数。要启用扩容，在源码的 `planner` 中写 `"capacity":"expanded"`。

**v29**　[自主分工与协同](V29.md)提供可编辑的战术计算模块、分项费用、重复计算优化和三种单兵指令。`expand` 把模块写入本地副本，`build` 可直接从引用模块的源码编译。新指令需要 `planner.coordination`，不改变原 `order` 的行为。

**v28**　[固定子集、原稿留存、断点续跑与多人跟踪](V28.md) 支持同一次步进观察多个成员，按动作关联派令、起手、释放、命中与射失。可从自测目录、cup/8 至 cup/11 赛事或两份策略开始。旧的单人命令仍可用。

## 从一份可运行的策略开始

```powershell
node strategy.js build strategy/flank.source.json my-flank.json
node strategy.js check my-flank.json formation.json
node strategy.js trace 17 my-flank.json 1 36 0 10
node league.js 17 my-flank.json 1 first-match.json
node cup.js run cup-small.json pair.json my-flank.json trend.json
node cup.js verify pair.json
```

构建、单场与赛事输出均须使用新文件名。除帮助外，`strategy.js` 的标准输出每行一条 JSON。失败返回非零退出码。已有普通策略可从第二步开始。正式交稿前用 `node cup.js check my-flank.json` 核对名称、指纹与成本。整赛还会检查选手之间重名、重复等情况。

## 用代码编写策略

v27 增加 `gale-source/2`。作者可以组合循环、分支、数组、表达式函数和规则模块。离线编译把源码变成可检查的指令数组。网页、单场和赛事只导入编译后的 JSON，不需要安装脚本运行时。

从[巡隙合击源码](strategy/search.source.json)开始。它给 16 × 16 个集结点维护跨拍敌情，扫描双方名册，为每个敌人统计附近友军，再让每个人选择一个命令。可编辑选点公式、时间窗、队形或目标偏好，重新编译后用同一输入比较。

```powershell
node strategy.js build strategy/search.source.json my-search.json
node strategy.js check my-search.json
node strategy.js trace 17 my-search.json 1 0 0
node strategy.js trace 17 my-search.json 1 27 120
node league.js 17 my-search.json 1 my-search-match.json
node cup.js run cup-v2-small.json my-search-cup.json my-search.json trend.json
node cup.js verify my-search-cup.json
```

**最小例子。** 把下列源码保存成 `scout.source.json`，用 `node strategy.js build scout.source.json scout.json` 编译。敌人受伤时更新本方记忆，主帅守位，其他人按距离和敌人刚损失的生命选敌。

```json
{
  "source":"gale-source/2",
  "name":"追击伤兵",
  "planner":{
    "tables":[["上次生命",50],["新伤",50]],
    "team":[
      "each @敌 in enemies {",
      "  新伤[@敌.slot] = max(0, 上次生命[@敌.slot] - @敌.hp);",
      "  上次生命[@敌.slot] = @敌.hp;",
      "}"
    ],
    "unit":[
      "if (me.role == 5) { order(ref(守位)); } else { order(ref(追击)); }"
    ]
  },
  "rules":[
    {"label":"守位","group":"lord","mode":"hold","at":[-24,0]},
    {"label":"追击","group":"*","mode":"attack","targetLimit":3,
     "score":"=hypot(me.x - it.x, me.z - it.z) - 0.3 * 新伤[it.slot]"}
  ]
}
```

### 算法源码速查

`planner.team` 与 `planner.unit` 可分别写成一段文本、文本行数组或[标准指令数组](STRATEGY.md#v8-算法指挥)。语句用分号结束，块用大括号，`//` 注释到行尾。支持中文名。`gale-source/2` 默认带空 planner，也能沿用旧源码的 program、unitProgram、函数、模块、标签和前缀表达式。

| 写法 | 作用 |
| --- | --- |
| `@分 = 2 * @前排 + 1;` | 赋值时引入局部变量。全军变量只在当拍有效，单兵局部量另按成员隔离。首次累加前建议显式赋零 |
| `for @i in 256 { … }` | 按 0 至 255 的顺序遍历。次数为正整数常量，可按当拍条件 break 提前结束 |
| `each @e in enemies { … }` | 遍历公开存活名册。可嵌套，内层也能读外层成员。用 @e.slot 保存稳定索引 |
| `if (@e.hp < 10) { continue; }` | 跳过本次迭代。可接 else 块。break 只退出最内层循环 |
| `热度[@i] = 0.8 * 热度[@i] + 1;` | 在全军段写跨拍数组，声明为 `["热度",256]`。写入立即可见。单兵段可读，私有状态用 `u0 = u0 + 1;` |
| `order(ref(突击));` | 当前成员选择有标签的命令。也可传计算出的规则下标。`order(-1);` 主动待命。未选令时按原规则优先级分配 |
| `"range":"=clamp(12 + u0, 12, 17)"` | 规则数值表达式、赋值右端和函数体可写以等号开头的中缀公式。语句中的表达式直接写即可 |

算术用 `+ - * / %`，比较用 `== != < > <= >=`，逻辑用 `! && ||`。优先级依次为括号、单目、乘除余、加减、大小比较、相等比较、与、或。普通逻辑运算会计算两边。条件取值可用 `if(条件,成立值,否则值)`。内置函数沿用正式表达式名，也能调用 functions 中的作者函数。形参与 program 变量仍用 `$名字`。`@名字`、数组名和标签直接写，例见源码。仅支持数字运算及规定的字段，不执行文件中的 JS。

### 如何定位选令问题

查看 `check` 中的 `planner`、`items` 和 `remaining`。`cells` 为已用数组格数，`team/unit` 列出两类局部变量，`writes` 列出程序段写入的单兵寄存器，`dispatch` 表示是否存在主动选令。`assignments/unitAssignments` 只统计原 program 和 unitProgram 的赋值。启用主动选令后，前面的通配规则无法证明后续命令被遮挡，工具会停止给出这种警告。

`trace` 的 `planner.team` 和 `planner.unit` 记录当拍计算结果，`order` 是请求的规则下标，`winner` 是实际胜出的规则。两者不同先看 group、quota、priority 和条件，`rejected: "order"` 表示该成员指定了其他命令。`writes` 统计成功写表次数，`sample` 只保留最先 16 次，`outOfBounds` 统计被忽略的越界写。读取越界返回零。

固定对照中，巡隙合击在均衡编制、标准地形、种子 17 对内置 1 时，第 0 步选中点 116，0 号执行规则 4。第 120 步点变为 152，27 号选择规则 2。第 240 步 0 号转为规则 0。追踪中的步号为决策前步号，规则下标从 0 开始。

## 让前哨通知接应队

[前哨接应](strategy/relief.source.json)让距集合点最近的四名刀盾兵先行，按成员自己记录的过线情况切换阶段。全军变量 `$阶段` 从等待到接应再到出击，使用 max 防止后退。超时或主帅附近出现敌人时有独立的转移条件。

```powershell
node strategy.js build strategy/relief.source.json my-relief.json
node strategy.js check my-relief.json
node strategy.js trace 17 my-relief.json 1 9 110 120
node strategy.js trace 17 my-relief.json 1 0 120
node strategy.js trace 17 my-relief.json 1 27 120
```

- 第 110 步看 9 号的 `personalBefore` 和 `personalAfter`。单兵程序把自己是否已过 x = −29 写进 u0。第 120 步看 0 号读到的 `signals.前哨.u0` 和 `layout.cols`。在这份均衡编制、标准地形输入中，报到数为 4，接应队由 7 列展开到 11 列。
- 27 号是弓手。检查 `pool` 里的 `claims`、`tier` 和 `score`，先取 tier 最低者，再取最低分。`layout.targetLimit` 为 0 表示本命令没有登记目标。计数每拍清空。
- 各队共享的是[编组信号](STRATEGY.md#跨组信号与区域查询)。如要表达“已经站稳而且当前可射”，由本人在 `unitProgram` 中组合自己的公开读数，再按组求和。用当拍位置判断的信号和上拍自报信号有时间差。

## 给 AI 作者的源码约定

[三路策应源码](strategy/flank.source.json)展示了带记忆的护卫、按兵种分工和三套独立评分。转换时变量、函数和模块名称只在本地使用。源码文件限 4 MiB，普通输出策略限 128 KiB，默认 planner 输出限 512 KiB，expanded 输出限 2 MiB。所有代码展开为静态数组，不能调用主机脚本。以下是可单独保存的简化源码。

```json
{
  "source": "gale-source/1",
  "name": "近卫轮值",
  "program": [
    ["到期", ["if", ["<", "danger", 10], ["+", "time", 4], "$到期"]]
  ],
  "functions": {
    "护卫中": {"params":["截止"], "body":["<", "time", "$截止"]}
  },
  "modules": {
    "近卫": [
      {"group":"guard", "label":"保护", "mode":"hold", "anchor":"lord", "at":[3,0],
       "if":["call","护卫中","$到期"], "quota":4,
       "priority":["if",["=","prev",["ref","保护"]],1000,"me.hp"]}
    ]
  },
  "rules": [
    {"group":"lord","mode":"hold","at":[-24,0]},
    {"use":"近卫"},
    {"group":"*","mode":"attack"}
  ]
}
```

- 必填 `source`、`name`、`rules`。可选 `program`、`unitProgram`、`functions` 和 `modules`。标识符以字母或下划线开头，允许中文、数字和下划线，最长 64 个字符。正式策略名称仍遵守 14 个 UTF-16 码元限制。
- `program` 按顺序赋值。左边写名字，右边和规则用 `$名字`。本拍首次写入前的读取取上一拍的值，开局为零。允许同名多次赋值。不得引用从未赋值的名字，也不要在表达式中混入裸 `m0` 等物理寄存器。
- `unitProgram` 左边直接写 `u0` 至 `u15`，右边可用全军变量、函数和本人的寄存器。单兵槽位由作者指定，方便其他编组按固定编号读汇总值。全军变量的自动分配会考虑单兵程序中的引用。
- `["call","函数名",参数…]` 展开数值表达式。参数在函数体内以 `$形参` 使用并优先匹配，同名形参会遮住全局变量。`{"use":"模块名"}` 在当前位置展开有序规则。函数和模块不能递归，展开受工作量和深度限制。编译器只检查实际展开的表达式。
- `label` 是展开后的唯一规则标签。`["ref","标签"]` 替换为从 0 开始的规则下标，适用于 `prev`。名称不能重复。引用编号与界面从 1 开始的显示编号相差 1。
- 编译器分析每次赋值之后还要用到的值，包含下一拍对旧值的读取。无冲突的名字可以共用槽位。`variables` 是名字到槽位的映射，`labels` 给出最终下标。使用启发式分配，不保证最少槽位。
- 重复出现、完全相同且不依赖单兵的整条 `if` 比较或逻辑条件，可自动移到程序末尾计算一次。`shared` 列出提取结果，名称以 `$#` 开头。保留原赋值顺序，避免额外存储坐标等数值导致舍入差异。提取导致校验失败时自动尝试原写法。函数复用本身只是展开，不保证减少成本。

## 看懂一份成本表

`node strategy.js check 策略.json` 对每个文件单独报告。网页「对战配置 → 策略检查」也能看到双方预算、前三个开销字段和可确定的规则遮挡。

| 字段 | 用途 |
| --- | --- |
| `accepted / error / firstOver` | 官方单份策略检查及错误。总预算超限时按分摊后的字段顺序给出越界位置，固定查询费用先计入 |
| `cost / budget / remaining` | 每方每个决策拍的静态上界、上限、余量。`v5Cost` 是旧公式对同一表达式的试算，`v5` 表示是否适合旧容量 |
| `items / shared` | 每个赋值和规则字段的计费，另加全军共用的盾列、局部查询和编组快照费用。路径从 0 开始 |
| `capacity / perActor / charged` | 选敌规则的最多领令人数、每人至多 50 个候选的成本、计算最坏组合时分给该规则的人数。`charged = 0` 仍可能实际执行 |
| `memory` | `written` 为已写名字，`carry` 为可能读取上拍值的名字，`peak` 为同时还要保留的值的峰值，`unwritten` 和 `reuse` 提示未赋值引用和一对可尝试复用的槽位 |
| `tactical / unitAssignments / unitMemory` | 是否需要 v13、每人赋值数和个人记忆诊断。v7 语法无法在旧赛程运行，v5Cost 对其没有准入含义 |
| `shadowed` | 早先无条件规则已覆盖全部适用兵种。仅报告能确定的一类遮挡。删除前请检查 `prev` 引用和队伍编号 |

### 选敌为什么只分摊 50 人

使用 targetLimit 时，每名候选另加一次比较，体现在评分项或单独的 claims 行。每人每拍只有一个最终命令，骑步混编分列也不会重复评分。把每条评分公式的单个候选开销乘 50，得到 `perActor`。仅主帅的规则最多 1 人，常数名额向下取整并限制在 0–50，动态名额按 50，两个约束取较小者。将各规则按 `perActor` 从高到低排列，依次分配不超过本规则上限的名额，总数最多 50。把低价位置换成仍有余量的高价位置不会降低开销，因此这个组合覆盖所有实际分配。优先兵种可能消失，始终按最多 50 个目标计。所有公式仍完整校验。

例一，三个兵种分别用 11 个普通节点评分，整个评分项共 50 × 50 × 11 = 27,500。例二，只有一个枪骑名额按坡度 `pace` 选人，若四个参数都是单节点，则为 1 + 1 × 50 × (1 + 32 + 4) = 1,851，含名额自身。条件筛选、优先级可能对同一人反复计算，仍分条收费。

## 查清某一拍为何没有按预想行动

```powershell
node strategy.js trace 17 my-flank.json 1 36 200 210 --slopes
```

参数依次是种子、赤方、蓝方、全场成员 ID、起始步、截止步。双方可以用正式策略路径或内置编号 0–11。默认均衡满编，赤方 ID 0–49，蓝方 50–99。省略范围时只看第 0 步，省略截止步只看给定起始步。范围两端包含在内，0–2399。`--slopes` 放最后。工具从开局确定性推进到指定窗口或终局，输出仅供本地作者调试。

1. 首行记录双方指纹、种子和范围。每行 `tick` 是步进前的步号，`tick=0` 发出的命令保存于第 1 步。每 10 步出现决策信息。
2. `before/after` 为本方程序写入前后记忆。`rules` 按顺序列出第一个未通过的条件，`priority/quota` 表示名额筛选淘汰。`position` 从 0 起，未超额时沿用名册顺序。获得名额后不再尝试后面的规则。
3. `winner` 是规则下标。`preferred` 为满足优先兵种的人数，`pool` 按实际遍历顺序给出候选和评分，同一分配档次内低分优先，同分沿用首项。`issued` 是已下发的命令。`execution` 记录本步移动阶段的目标与改选原因，包括 `ignore`、`hold-reach`、`self-defense`、`target-down` 和 `no-command`。
4. `inactive` 标识死亡或倒地。`events` 记录当步与该 ID 相关的事件。移动目标、起手、放箭和实际命中可以不同。调试数据不进入策略输入，也不会改变比赛或战报。
