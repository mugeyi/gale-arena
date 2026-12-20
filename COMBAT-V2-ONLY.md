# 《将弈》战斗判定 V2 迁移与验收

2026-12-20，本机 Windows 10.0.26300 x64，Node.js v26.14.0，Edge 159.0.4402.72。主工程和 [r2 开发包](Gale-Strategy-Kit-v24-CombatV2-r2.zip)只运行战斗判定 V2。旧档按用户选择在[隔离的旧版环境](history/README.md)复算。

| 用途 | 现行入口 | 文件边界 |
| --- | --- | --- |
| 对战、跟拍、战术回放、双窗和动作演示 | `npm.cmd start` | 正式单场 v11，`combatVersion = 2`，`movementVersion = 1`，`ruleset = 63` |
| 单局和赛事 | `node league.js`、`node cup.js`、网页联赛 | `gale-cup/5`、`gale-plan/5`、`gale-m4/4` |
| 旧战报与旧成绩 | `npm.cmd run history:verify -- 文件.json` | v2–v10 单场或 cup/1–4 完整赛事。使用 Git 中的接入前版本，文件逐份复算 |
| [静态分析](replay-analysis/README.md) | 只读本地文件 | v10、v11 与 cup/4、cup/5，识别版本及字段组合。不会推进对局 |

## 基线与交付

工作树为 `D:\codex\workspace\AIPK`，分支 `feature/m472-reconstruction`，HEAD 为 `6f1bf2a35adb6b0f2d1f80cbca80493234eeac12`，起始领先上游 12 个提交。开始时已有 37 个已跟踪文件改动和 58 条未跟踪记录，含双版本接入、动作与造型工作。本轮保留这些工作，未暂存、提交或推送。按[起始记录](.experiments/v2-only-Klj2wv/origin.json)和[本轮逐文件变更](.experiments/v2-only-Klj2wv/changes.json)区分本轮增量。该清单记录 57 处文件修改、18 份原样迁移和 12 份新增文件，另有一份证据索引。本机 ZIP 和实验目录按原仓库规则忽略。

| 对象 | SHA-256 |
| --- | --- |
| 切换前工作树的命令行内核 | `df55af76e6d9c74696bf1486389e523fb7338a5f6affa64329b27002c92c8b44` |
| 本轮 V2 命令行内核及 r2 包内核 | `d631796824e0d8054d12271f75e3439879840a65cadd2c86d0efdaf2ecbfcba2` |
| 本机生成的 r2 ZIP | `504555bf56a5e48281e75c79fa57f4ea072895955e706e749863d13eb05d957b` |
| 旧档复算内核 | `b0b01af5ae19150135aa1357b0426f0265cf6df82d5fc9480445e1145ececfa6` |

## 源码核对

- [切换前入口采样](.experiments/v2-only-Klj2wv/entry.json)中，`init` 和未传第三参数的 `playExample` 产生 v10，`startBattle` 和显式启用当前规则的对照产生 v11。旧版 [main.js](.experiments/v2-only-Klj2wv/before/main.js) 的跟拍链接也调用了低层初始化。赛事的具名常量与 `currentCup` 分别指向 cup/4 和 cup/5。同一个种子会因入口不同使用不同判定。
- [sim.js](sim.js) 和[版本标识](combat-v2/version.js)固定使用 V2。清除旧派发、到期命中、旧盾角、近似人马分区和旧箭落点回退。保留第十轮 K 与第十一轮骑手盾面定位修正、20 Hz 步长、每 10 步同拍下令、单地图、五常规兵种与主帅。移动对照页保留分排和绕行的前后比较，两窗均用 V2，实验移动状态禁止导出正式战报。
- [单场](replay.js)与[赛事](arena.js)在入口核对标记，再从初始输入复算。网页、命令行和独立包拒绝旧档、错误组合和实验标记。主界面、双窗、选手跟拍和近景改用 V2 实际事件。六份随包赛程均为 V2。四份被替换的原始赛程另存于[历史目录](history/schedules/)。
- [历史工具](history/isolated.mjs)在独立目录提取固定提交并先核验内核指纹。18 份旧源码按原字节移至[历史资料](history/v1/)。根目录移除旧研究和旧验收的直接 npm 快捷命令，保留隔离验收入口。旧语料、旧包和封存报告均未改写。

## 既有实测

[原接入报告](combat-acceptance/INTEGRATION.md)与[原证据](combat-acceptance/evidence.json)对应 r1 双版本工作树。原检查 `node combat-acceptance/check.mjs` 在本轮修改前已经无法完整通过。原浏览器清单中的 `armour.js`、`company.js` 与起始文件的哈希不一致，当时命令行内核仍与原清单一致。本轮未修改这两个文件。原回退补丁、兼容脚本及预期只适用于当时的版本。旧报告保留原始链接，已迁出的源码可在 [history/v1](history/v1/) 按文件名定位。

[原 M4.2 记录](RESUME.md)中的并队样例为 V1 第 391 步并入，第 468 步起稳定到位。该结论在旧内核下继续验证。没有用 V2 的时间改写旧验收值。

## 本轮新实测

具体命令、日志和哈希见[本轮证据索引](combat-checks/evidence.json)。`npm.cmd run test:evidence` 可在保留本机结果及本次 ZIP 的环境中只读核对。普通核心回归独立于这些本地日志。

| 检查 | 结果 |
| --- | --- |
| [核心回归](.experiments/v2-only-Klj2wv/core-release.log) | 覆盖版本拒绝、换边、六套编制、单帅阵亡与同步双亡、末步优先级、9 个跟拍入口和 23 个近景。种子 17，策略 0 对 1，均衡编制，标准行军，赤方在第 2153 步获胜，共 1401 条事件 |
| [K 对照](.experiments/formal-v2-baseline-1797731329706/results.json) | 140 局逐局比对除版本字段之外的终局报告与全程判定记录，全部匹配。骑手盾面专项返回原来的 bind |
| [播放与续演](.experiments/formal-v2-playback-1797731581006/results.json) | 核对 17 个时刻，0、475、1341、2153 步存取后获得同一终局。切换前的[两份 v11](.experiments/v2-only-Klj2wv/existing-v11.json)及[原 cup/5](.experiments/v2-only-Klj2wv/existing-cup.log)也复算通过 |
| [移动与中断](.experiments/v2-only-Klj2wv/movement-v2.log) | 4 组转向、8 份切换前 [V2 对照](combat-checks/movement.json)和 46 条中途续演通过。种子 30251，策略 9 对 11，步兵偏重、坡速开启。第 401 步并入，447 步首次到齐，471 步六人转护卫，582 步起稳定至第 600 步。换边相同 |
| [网页实机](.experiments/formal-v2-browser-only-1797732629757/results.json) | 页面拒绝旧单场和旧赛事，导入 v11、475 续至 476 步、实际播放到终局、导出复核、导入赛事、失马跟拍、步射与四个移动页面均通过。三份并队样例双向跳转通过 |
| [双窗](.experiments/formal-v2-watch-duo-1797732832705/results.json)与[联赛](.experiments/formal-v2-watch-cup-1797732831037/results.json) | 双窗两份导出与 3 处跳转均与 Node 相符。网页 Worker 完成一组换边赛，完整赛事与 Node 相符 |
| [独立包](.experiments/v2-only-Klj2wv/kit-release.log)、[依赖](.experiments/v2-only-Klj2wv/inputs-release.log)和[静态分析](.experiments/v2-only-Klj2wv/static-release.log) | 工程外解压核验 78 个文件、27 份策略、6 份赛程、单局与换边赛、8 条续演和旧档拒绝。递归依赖失效检查与原 55 项静态检查均通过 |
| [版本隔离](.experiments/v2-only-Klj2wv/isolation.json) | 8 份旧单场与 4 份旧赛事在旧环境复算通过，主工程逐份拒绝。旧版入口拒绝两份 V2 文件。另跑[原核心](.experiments/v2-only-Klj2wv/legacy-final.log)、[原移动](.experiments/v2-only-Klj2wv/legacy-movement.log)和[封存检查](.experiments/v2-only-Klj2wv/historical-final.log) |

## 推断与边界

固定输入比对支持本次清理保持已验收的 V2 判定。并队时间差在切换前的 V2 已存在，不能据此判为本轮移动回归。测试未穷举全部输入、浏览器和运行时，也未开展外部策略盲测、平衡调参、体力研究或 S3 实验。旧档复算通过只确认相应输入在指定内核下的结果，缺移动标记的历史中途文件仍可能存在后续歧义。
