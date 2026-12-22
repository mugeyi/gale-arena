# V34 独立开发包验收

起点为 main 的 96e71c477122adaa3dff5c419bbf22dda7e85c64。Windows x64，Node.js 26.14.0。见[机器记录](evidence.json)、[测试输出](results.txt)与[专项检查](test.mjs)。ZIP 保存在本地，仓库保留构建程序、公开输入哈希和验收记录。

## 源码核对

[打包器](../kit-manifest.mjs)沿用 source-inputs.js 收集 66 个运行模块，保持模块相对路径、工作线程和数据表。新增包根启动器。主工程及包内的 [strategy.js](../strategy.js) 共用 launch，match 与 cup 复用原命令实现。战斗、策略解释器、容量与计费文件无改动。V34 选用模块目录，未做源码压缩合并。

[清单检查](../strategy/session.js)对照包标识、入口、运行模块与内核，doctor --resources 额外读取三份文档和八份精选 JSON。普通 doctor、trace、test、resume 不依赖资料文件。清单哈希仍用于区分不同发行。清单用于一致性检查，不能认证来源。研究和赛事扩展只增加各自子目录。

[指南生成](../kit/guides.mjs)复用策略接口与编写、战果、协同、诊断章节。旧 ARENA.md 的作者口令指向 v30 包和 v10 协议，实际策略接口已为 v11，复制口令可能漏用个人战果。已更新版本和路径。主工程根目录的旧命令仍可用。旧包专属脚本与旧证据须在对应版本使用。

## 研究包 r2 增补

以 7cf9821 为基线，核心和赛事扩展仍为 r1。研究包 r2 保留 V27 六份稿件，并加入 V30 五份封存成品及研究版报告。逐组双视角 CSV 按官方 R 编号排序，以 S1 至 S3 代替抽签值。仅提取[指定原件](../kit/v30-inputs.json)，核对哈希、360 组双方对应关系及五方积分，输出按[交付清单](../kit/public-v30.json)复核。已持有 r1 的作者在干净目录解压核心和 r2 即可。本轮 Node.js 26.14.0 执行 `npm.cmd run test:v34 -- --extras` 通过，55 个研究文件逐项核对，11 份策略全部通过 check。另执行研究包 README 示例，五组十场完成。见 [r2 验收证据](research-r2.json)。未复算历史全赛。下方原始验收数据属于 r1。

## 构建与复验

在仓库根目录使用 PowerShell。每条构建命令只生成一个包。同名 ZIP 存在时拒绝覆盖。研究包需要此前公开分发的 V30 挑战赛目录（含 [V27 资料](../kit/public-v27.json)）和 V30 正式归档目录（含 sealed、TABLES.md 等）。准备脚本输出到新目录。核心包、赛事扩展及核心验收均不需要这份外部输入。

```powershell
.\build-kit.ps1
.\build-kit.ps1 -Kind arena
node kit/prepare-research.mjs 'D:\公开资料\Gale-v30-AI-Challenge' 'D:\评测归档\2026-12-22-r1' .work/research-inputs
.\build-kit.ps1 -Kind research -ArchiveDir .work/research-inputs
npm.cmd test
npm.cmd run test:kit
npm.cmd run test:v34
npm.cmd run test:v34 -- --extras
```

最后一条覆盖上一条并核验扩展包。本轮运行带 --extras 的完整分支。专项脚本保留 .work/v34-* 供核对。不同时间重建的 ZIP 元数据可变化，按内容核对清单和模块指纹。

## 既有实测与本轮新实测

V33 [原记录](../v33-checks/evidence.json)给出内核指纹与旧包身份。原包 118 文件、308160 字节。本轮 V34 核心包 80 文件、267016 字节，根目录六个文件及两个目录。内核 SHA256 与 V33 一致，工具与清单指纹已更新。

- 五项核心回归通过，含六种编制、1200 条轨迹、原始战报、换边、计费与负对照。核心回归在开发过程中运行，最终包另按下列入口独立验证。
- test:kit 在系统临时目录核对 ZIP、编译与追踪、旧输入拒绝、单场、赛事复算及 8 条续演。测试另传入主工程 trend.json 和 cup-v2.json 作为对照输入。旧参数 --v24 仍以退出码 1 拒绝，统一入口把错误放入 JSON 标准输出，测试按实际输出断言。
- test:v34 -- --extras 对照核心包全部文件，编译六份源码，校验文档链接。种子 17，标准编制，平地，截锋对内置 0、1、2。先跑一组，再移走所有资料，用两线程续跑余下两组。三份完整赛事逐项等于主工程重算，重复续跑复用三组。验证 failures、review、v17 单场恢复，篡改工具、轨迹表或入口被拒绝，修改示例仅影响资料校验。
- 研究包 42 文件，六家公开策略全部通过 check。赛事扩展 9 文件，批量练习生成 24 组，实跑一组后按要求暂停。另用 prepare 核对四份赛程，cup-v2、cup-demo、mount-cup 加 mount-plan、bow-cup 分别为 1、6、12、12 组，未全量跑完扩展联赛。
- 在另一个全新解压目录依次执行包内 README 的六条命令，完成编译、检查、暂停、续跑与复盘。测试输出中 false 为暂停后 complete 的预期值，随后为 true。

## 推断与边界

根目录入口和必读文档减少，可能降低外部作者定位成本。未测量外部 AI 上手时间、上下文用量或竞技收益。未重跑网页、非 Windows 平台或独立盲测，不据此关闭 M2。
