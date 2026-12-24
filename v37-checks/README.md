# V37 公开技术验收

基线 codex/v36-tactics 的 3265a76c7c3b836927f49cdb9e9293af0756a47b，起始工作树干净。分支 codex/v37-attribution。环境为 Windows x64、PowerShell 和 Node v26.14.0。使用方法见 [V37](../V37.md)，版本、分组、结果和发布指纹见 [evidence.json](evidence.json)。

## 源码核对

- [trace](../strategy/trace.js) 的 --outcomes 为显式开关。[逐箭账本](../strategy/outcomes.js)从步前读取生命和命令上下文，步末使用射击记录与同一步伤害事件。跨窗动作从开局预热。按局、方向、原阵营槽位、起手步、计划释放步识别动作。按 [advance](../combat-v2/arrows.js) 追加接触与命中的顺序核对攻击者与受击者，要求实际发射数、结算数和在途集合守恒。射程、受击打断、友军阻挡导致未放箭时单列原因。
- [sim.js](../sim.js) 在同时扣血前调用 [creditStep](../combat-v2/credit.js)。报告的事件顺序封顶与按比例分配并列，组内多击只给组信用。下一决策开始前检查本人存活、feedback 开关和实际信用字段，不把未到来的反馈当作已读。
- [压力窗口](../strategy/pressure.js)按步前坐标检查双方，按步末有效人员损失记录伤帅。进入时记录友军位置和直线到达估算，近帅动作区分移动改瞄、另选起手和阻断原因。没有执行移动的存活者在窗口原因里记为 inactive，可用逐步跟踪核对倒地。伤害、箭和反馈仅统计选中攻击者，压力观察两军全员。
- 战斗、协议、计费和胜负判定未修改。内核与 V35、V36 同为 293f9311…，V34 的 49eef4ec… 与现版本差异见 [V35 验收记录](../v35-checks/README.md)。旧版与新版均独立模拟。

## 既有实测及公开交接复核

V34 第三届资料仅取开发窗口获准的 shared 目录。用 [shared.mjs](shared.mjs) 读取既有交接并分范围核对，以下统计不能合并。

| 范围 | 本轮对已有证据的核对 |
| --- | --- |
| 全赛 1,080 组 | 从主榜复加 204 平、3,036 分。202 超时、2 双亡、0 孤帅超时为组织者报告，其中前两项之和与平局数一致。 |
| 首末两签 360 组 | metrics 汇总 5,289,594 次可派与同数领令，近帅 561,129 人步，冷却 285,338，move 88。 |
| 17 个摘录组 | 核对双方记录。Xdaa56b8 在步前 519 起手、534 发射、552 伤帅 14，此时移动目标为 7，560 有反馈。X7ba7587 等六签为 443 起手、446 冲锋伤帅 43。X3ee867b 在 667–669 为 move，670 起手。厚阵 Xae1b2d6 末存 4 和 32 人，圈内起手 22 和 7 次，Xc5ff2a6 末存 8 和 26 人，起手均为零。 |

这些步骤复核匿名证据的内部一致性，无法代替组织者用原生杯逐组复算。

## 本轮新实测

| 项目 | 结果 |
| --- | --- |
| 公开逐箭基准 | 种子 17，标准平地，内置 0 对 1。两向各 431 支，抵达 213、落空 183、友挡 31、敌截 4，终局在途 0，含 1 支射手死后结算。按原阵营槽号匹配后每支箭的起手、发射、原目标、接触、分类、结算步和个人信用一致。 |
| 发射与准备 | 每向另有 holdFire 322、目标消失 43、受击打断 11、中断 2，未发射不记落空。发现只伤马、移动改瞄及起手转火实例。弓重终局仍在途 2 支。人为在步前 305 清空蓄力或移开目标，分别触发 cancel 和 range。额外用合成动作记录检查未发射分类。 |
| 回放与部分窗口 | 正式 archive、restore、seek 对齐 [80,292,306]。步前 291 瞄准 7，步末 306 放箭。320–323 首尾均在途，未输出接触结果。步前 324 到步末 325 被 6 截获，失血 17。启用反馈后在 330 可读 17。另用独立包 review 复查 V34 公开杯第一组同一箭。 |
| 同拍与终局 | 29、16 对残血 32，按来源列出正逆有序损失 29/3、16/16，个人信用均 21/11。同源多击按组标记。人工近帅穿越为 [3,7)，没有决策拍。控制末段双帅对战，双亡、双方各自末步斩首和超时分开。 |
| 跨版 | 内置、历史和合成各一对，六编制、双地形、17 和 19 两枚种子，72 组 144 场。V37 独立包六杯 verify，另开诊断重跑并调用 mirror。同向完整状态及有序事件哈希零差异。共 37,840 支已发射，终局在途 338 支。12 个单场回放往返一致。 |
| 恢复和旧包 | V34 原包逐杯 verify 通过。V37 每对以单线程运行首组，3 个工作线程恢复其余 23 组，策略 ID、成本、状态、事件、成绩、摘要与 V34 整批结果一致。V35 无资料恢复及版本、赛果、指纹、缓存篡改测试和 V36 分支、协同、拆组回归通过。 |
| 工程和独立包 | npm.cmd test 通过，覆盖六编制、1,200 条轨迹、镜像、终局及负例。test:kit 通过，含 7 份示例、1 份 V2 赛程、单场、双向杯赛和 8 项续演。核心 88、研究 56、赛事 9 个文件，完整包 153 个文件，逐文件校验通过。 |

## 复现入口

从干净目录解压公开包。下例 bench 下的 kit 为本版核心目录。cross-XXXXXX 指向 v35-checks/regression.mjs 生成的 V34 公开输入目录。本轮读取此前保留的 .work/v36-bench/cross-x3ApaZ，未覆盖旧证据。shared 检查依赖本地已开放的匿名交接。构建只在同名 ZIP 不存在时执行。

```powershell
npm.cmd run test:v37
node v37-checks/shared.mjs
npm.cmd run test:v36
npm.cmd run test:v35
npm.cmd test
node kit-manifest.mjs .work/bench/kit core
tar.exe -xf Gale-Strategy-Kit-v34-Complete-r1.zip -C .work/bench
node v35-checks/regression.mjs .work/bench
node v36-checks/resume.mjs .work/bench/kit .work/bench/cross-XXXXXX .work/bench/Gale-V34-AI-Challenge
node v37-checks/cross.mjs .work/bench/kit .work/bench/cross-XXXXXX
./build-kit.ps1
./build-kit.ps1 -Kind arena
./build-kit.ps1 -Kind research -ArchiveDir .work/bench/Gale-V34-AI-Challenge/research
node v35-checks/release.mjs
npm.cmd run test:kit
```

本轮产物位于 .work 下的 v37-test-WFY7XS、v37-cross-r3jgeF、v37-shared-GqgTNY、v36-resume-uTHo6c、v36-unit-kFQMnj、v35-unit-qU2se5 与 release37-TgSO9p。

## 推断和未验证范围

归因可解释命令在哪一步失效，无法从一条记录推出替代战术必胜。护卫时间为静态估算，没有预测坡地、拥堵与后续转向。现有公开样本未证明必须增加战时观测或改变同组移动，未开展新机制试验。若后续发现稳定缺口，再逐项登记指标、成本和回退条件，用两种以上战术和相同对手双向复核。

组织者持锁的 V34 原赛程 1,080 组及指定战例仍需独立回归。外部等时试用目标为至少五名独立作者中四名答对十例中的九例，定位时间中位数下降 30%，无未来信息误报。本轮没有完成上述两项外部验收。
