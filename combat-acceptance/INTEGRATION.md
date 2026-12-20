# 《将弈》战斗判定 V2 正式接入记录

2026-12-19　按用户确认结束探索，正式新局默认使用第十轮 K，仅吸收第十一轮骑手盾面定位修正。未引入 L11、overlap11 或新的节奏与平衡调整。主战场、双窗、网页联赛、命令行新单局和独立包已接通。

[实战战报](../.experiments/formal-v2-playback-1797721887474/v11-2153.json) · [中途战报](../.experiments/formal-v2-playback-1797721887474/v11-475.json) · [换边赛事](../.experiments/formal-v2-watch-cup-1797722407731/cup.json) · [回退手册](ROLLBACK.md) · [证据索引](evidence.json) · [策略开发包](../Gale-Strategy-Kit-v24-CombatV2-r1.zip)

## 起点与协作边界

本机工作树 `D:\codex\workspace\AIPK`，分支 `feature/m472-reconstruction`，HEAD `6f1bf2a35adb6b0f2d1f80cbca80493234eeac12`，起始领先上游 12 个提交。接入前已有 14 个已跟踪文件改动和多项未跟踪工作。[起始状态](../.experiments/formal-v2-1797720867921/origin.json)保留了当时的目录与文件指纹。本轮没有暂存、提交、推送或覆盖历史验收文件。

新增 [正式模块](../combat-v2/version.js)、两份 V2 赛程和本目录。对 30 个已有文件的增量见[逐文件前后指纹](../.experiments/formal-v2-1797720867921/changes.json)和[仅本轮的差异](../.experiments/formal-v2-1797720867921/integration.diff)。差异以开始工作时的实际内容为准，不能用整个工作树与 HEAD 的差异代替。共享入口只接线，动作侧继续维护角色、武器、姿势和素材。未写入人体或马匹模型、动作包、实验场、历史策略和其他窗口的研究目录。

## 源码核对

| 入口 | 分派或变化 |
| --- | --- |
| [sim.js](../sim.js) · [配置](../combat-v2/settings.js) | 新局调用 `startBattle`。沿用 20 Hz 固定步、每 10 步下令和移动版本 1。V2 使用动作时间、方向承诺、八段扫掠、刃向与盾面、近身和让位、箭路截获、冲锋与拒马。同一步先确定受击对象，再扣血和处理离鞍。保留 `init` 缺省 V1 供旧演示和历史研究使用。 |
| [骑手受体](../combat-v2/sweep.js) | 同一编号可对应马身、马颈与骑手。已命中骑手盾条且首个同号对象无盾时，再按骑手部位取同一盾条。保留初触时刻、接触点、武器长度和原有可达性复核。 |
| [单局](../replay.js) · [双窗](../wheel-frames.js) | 新战报 v11 必须含 `combatVersion: 2` 与 `movementVersion: 1`。从输入复算，禁止试验字段与错误组合。v2 至 v10 沿原规则。双窗增量回放清除上一帧已删除或重新插入的字段，逐步反馈不写入战报。 |
| [联赛](../arena.js) · [命令行](../league.js) | 新赛事 `gale-cup/5`、`gale-m4/4`，策略仍为 `gale-plan/5`。新建用 `currentCup`，旧常量及显式赛程沿原版。换边同时检查在途箭的离弦点、起止点和目标编号。普通批量输出单列目录，历史批次继续选原规则。 |
| [动作衔接](../view-motion.js) · [角色](../company.js) · [本机服务](../server.js) | 读取动作进程、命中窗和当步接触结果，驱动剑盾、握枪、骑乘、弃射与离鞍。服务只增加正式模块路径。浏览器和独立包无需实验场或私有回放。 |

## 既有实测

[第十轮评审](../combat-lab/release/DECISION.md)和[第十一轮评审](../combat-lab/eleven/DECISION.md)保留原时点结论。K 在普通混编下的拒马收益有限，部分偏弓对骑兵、密阵和战斗时长仍有风险。第十一轮分档恢复增加过超时，故未采用。此前实验场的耗时和几何精度只适用于当时的版本与样本。

## 本轮新实测

Windows 10.0.26300，Node v26.14.0，i9-12900H。接入前内核 `b0b01af5ae19150135aa1357b0426f0265cf6df82d5fc9480445e1145ececfa6`。正式内核 `df55af76e6d9c74696bf1486389e523fb7338a5f6affa64329b27002c92c8b44`。内核指纹按 `cup.js`、`league.js`、`sim.js` 的递归源码清单计算。运行均在本工程根目录发起，脚本与输入见[索引](evidence.json)。

| 检查 | 实测结果 |
| --- | --- |
| [K 对照与故障复现](../.experiments/formal-v2-baseline-1797721887467/results.json) | 140 场全部跑到终局，仅去掉新增的战斗版本字段后，完整报告和逐步判定序列均与原 K 对应摘要一致。84 场百人对局 6 场到期，48 场 34 人对局 1 场到期，另有 8 场定点试验。种子 107 第 1402 步使用第十一轮保存的两人姿态，56 号触及 40 号骑手盾条 0，首触为 1401.13134765625。可达性复核返回 `bind`，没有空引用或额外伤害。该先导姿态单独验证。 |
| [兼容和换边](../.experiments/formal-v2-compat-1797721887470/results.json) | 接入前实际内核生成 v2 至 v10 各一份第 303 步档，逐一续演并核对终局与完整导入。另测 v10 缺移动标记、篡改拒绝、己方与敌方观测边界、V1 与 V2 联赛复算。种子 43 坡地 20 人和 60 人换边均通过。60 人终局有两支在途箭，篡改落点高度 1 厘米会被拒绝。 |
| [回放](../.experiments/formal-v2-playback-1797721887474/results.json) | 种子 17、均衡 50 对 50、内置 0 对 1，赤旌击败苍羽主将，2153 步即 107.65 秒，1401 条事件。倒序抽查 17 个时刻，普通回放、动作回放、双窗及其动作回放与正向直跑一致。第 0、475、1341 步续演与终局重载均得到同一战报。 |
| [主战场](../.experiments/formal-v2-watch-main-1797721892979/results.json) · [双窗](../.experiments/formal-v2-watch-duo-1797721949466/results.json) · [联赛](../.experiments/formal-v2-watch-cup-1797722407731/results.json) | Playwright 启动无头 Edge 159.0.4402.55，1440 × 940，RTX 3060 Laptop，D3D11。实际页面用 4 倍速跑完全局，检查跟拍、0.25 倍速、退进一帧、拖动、导出、v11 续演和 v10 导入重开。主界面 12 次状态比对，双窗两边各 3 个时刻，Worker 生成换边赛事与 Node 逐字段一致。页面错误记录均为空。 |
| [回退演练](../.experiments/formal-v2-watch-fallback-1797722410650/results.json) | 隔离副本只切换新局默认版本。命令行终局与接入前 V1 相同。页面从 V1 导入 V2 第 475 步并推进到 476，重开为 V1，网页联赛回到 cup/4。命令行仍能复算 cup/5。单行补丁通过 `git apply --check`。 |
| [核心回归](../.experiments/formal-v2-1797720867921/core3.log) · [移动回归](../.experiments/formal-v2-1797720867921/m42b.log) · [独立包](../.experiments/formal-v2-1797720867921/kit.log) | `npm.cmd test` 13 项、`npm.cmd run test:m42` 5 项通过。隔离观战副本补入原先漏复制的六个 GLB 和三个 Three.js 模块。原期望值未改。执行 `.\build-kit.ps1` 与 `npm.cmd run test:kit`，独立解压 80 个文件，27 份策略、两版赛事、单局和 8 个续演样本通过。 |

![正式实战中的枪骑冲锋](../.experiments/formal-v2-watch-main-1797721892979/charge.png)

[密阵近战](../.experiments/formal-v2-watch-main-1797721892979/short.png) · [骑手跟拍](../.experiments/formal-v2-watch-main-1797721892979/rider.png) · [双窗慢放](../.experiments/formal-v2-watch-duo-1797721949466/split.png) · [联赛结果](../.experiments/formal-v2-watch-cup-1797722407731/competition.png) · [回退后续演](../.experiments/formal-v2-watch-fallback-1797722410650/continued.png)

## 推断与未验证边界

现有证据支持本机正式接入及按版本回退。样本内仍有超时，普通战局拒马效率和兵种平衡没有得到新的普遍性结论。未执行外部策略正式盲测、跨设备帧率验收、跨 Node 版本一致性或所有编制穷举。缺移动标记的早期 v10 中途档仍有歧义。旧版程序不能读取 v11，请保留新包。

运行 `node combat-acceptance/check.mjs` 可只读核对本次证据，不重新打比赛。完整命令、指纹和本机证据路径见[索引](evidence.json)。旧样本依赖本机 `.experiments` 和 `.work` 资料，ZIP 仅供策略与赛事使用，不能取代验收归档。
