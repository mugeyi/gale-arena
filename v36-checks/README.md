# V36 多人派令验收

起点为 codex/v35-strategy-lab 的 7c0abaeecb6bbe8e94cb783848a45d1813d9bf90，工作树干净。开发分支 codex/v36-tactics。Windows x64、PowerShell、Node v26.14.0。详见[使用指南](../V36.md)和[结果与指纹](evidence.json)。

## 源码核对

- [语法](../strategy/syntax.js)把每个 first 展开为一个块内重置的局部变量与并列判断。用惰性 if 表达式跳过剩余条件。命中记录为分支序号，配额落选由原 orders 机制处理，已有独立 if 仍按原顺序执行。[编译器](../strategy/compiler.js)复用原正式准入和最坏成本检查。splitSlots 逐槽复制规则并合取原条件，受原规则数和展开预算约束。
- [位置](../strategy/origins.js)与[追踪](../strategy/trace.js)把规则和申请记录关联到作者输入。源码映射在正式策略外。编译产物不含标签，独立赛事没有源码映射。[协同诊断](../strategy/signals.js)在决策前复制战场，记录协同表的索引读取，逐表清零后比较同拍全队存活者完整命令。不会推进原局、写入下一拍或改变胜负。
- [计费](../program.js)、[派令](../orders.js)、[战斗](../sim.js)和[换边核对](../arena.js)未改。V36 与 V35 内核同为 293f9311…，工具与清单指纹不同。V34 的 49eef4ec… 与 V35 之间的移动邻近检查调整见 [V35 记录](../v35-checks/README.md)，跨版本重新模拟。

## 既有实测

V34 第三届反馈中的长链、求援和点位问题用于选择公开复现输入。V35 原先保存的 V34 三对公开输入及六杯用于本次恢复测试。原始六稿和隐藏签没有进入开发包。本轮没有将上次 552 组实验计入新结果。

## 本轮新实测

| 验收项 | 结果 |
| --- | --- |
| 分支与旧语义 | 16、17、24、32、64 支均对照独立手写条件，覆盖首中、尾中、重叠、无命中、原有命令、配额和候补。每种 139 拍，双方逐人命令、各拍分组、终局和有序事件一致。最大样本 5,988 字节、43,451 静态成本。旧 if 后写仍覆盖。 |
| 命名和失败保护 | 标签同步改名 ID 不变，插入、重排仍命中对应槽。11 个负例均拒绝，包括未知、重复、混淆、下标、动态派令、副作用、局部名冲突、非法槽位和超预算。 |
| 领令与协同 | 单令、候补、自然匹配分别 1、50、50 人领令。前序登记存在或移除时评分为 14、0。上报读值 0→7。独立样本覆盖仅发布、未执行、读零、读入未使用、读后改变命令。动态遮蔽告警与实际选中可同时出现。双哨第 10 步单表清零有 34 人命令字段不同，打开和关闭诊断的整局状态与事件哈希一致。 |
| 个人点位 | face 为 0 时同组 z 为 ±12.605，拆组 ±12。90 度时同组 x 为 -17.395 和 -18.605，拆组均为 -18。示例增加 1 条规则，费用 1,650→2,200。混合骑步、减员、落马、转向、坡地与换边按手写拆组逐拍核对。减员和坐骑失血在第 3 步人工注入，仅用于压力测试。槽 0 在两侧均于第 191 步首次被决策采样观察到距命令点不足 1 米。 |
| 多稿回查 | 独立包内 compare 后 report --coverage 1 保留展开标签，推进规则首轮领令 48 人次、次轮 3,515 人次。 |
| 跨版复算 | 内置、历史、合成各一对，六编制、平地和坡地、种子 17 与 19，共 72 组 144 场。V34 原包和 V36 各 verify 六杯通过。V36 每对单线程跑 1 组后以 3 个工作线程恢复余下 23 组，准入 ID、费用、双向结果、状态和有序事件指纹、杯文件摘要与 V34 整批一致。另有 12 个主工程单场与同向指纹及回放往返一致。 |
| 旧源码 | V34、V35 各 6 个源码示例，经当时和本版编译所得正式字节、准入 ID、成本与预算一致。 |
| 工程回归 | npm.cmd test 和 npm.cmd run test:v35 通过。覆盖旧战报续演、镜像、实验恢复、无资料续跑、版本与缓存篡改、赛果与摘要篡改拒绝。 |
| 独立包 | npm.cmd run test:kit 在工程外解压，验证 7 份示例、1 份 V2 赛程、单场、双向杯赛、旧输入拒绝和 8 项续演。 |
| 分包 | 核心 86、研究 56、赛事 9 个文件。完整包 151 个文件，解压后逐文件比对清单和公开资料指纹，保留 V27 和 V30 共 11 份历史稿。 |

## 复现

在工程根目录执行。专项测试写入 .work 下新建目录。以下 bench 用空的新目录，V34 Complete r1 解压后应有 Gale-V34-AI-Challenge 子目录。sources 的最后一个参数指向独立 V35 包根目录。resume 的第二个目录参数为 regression 产生的 cross-*，本轮恢复测试复用此前生成的同输入目录。不要覆盖已有 ZIP。

```powershell
npm.cmd run test:v36
npm.cmd run test:v35
npm.cmd test
node kit-manifest.mjs .work/bench/kit core
tar.exe -xf Gale-Strategy-Kit-v34-Complete-r1.zip -C .work/bench
node v35-checks/regression.mjs .work/bench
node v36-checks/resume.mjs .work/bench/kit .work/bench/cross-XXXXXX .work/bench/Gale-V34-AI-Challenge
node v36-checks/sources.mjs .work/bench/Gale-V34-AI-Challenge .work/v35-bench/kit
./build-kit.ps1
./build-kit.ps1 -Kind arena
./build-kit.ps1 -Kind research -ArchiveDir .work/bench/Gale-V34-AI-Challenge/research
node v35-checks/release.mjs
npm.cmd run test:kit
```

本轮本地路径为 .work/v36-bench/cross-x3ApaZ、.work/v36-resume-WU11Ep、.work/v36-unit-xKrxB7、.work/v36-sources-4t2nQc、.work/v35-unit-HvNaPl 和 .work/release36-27147o。恢复对照读取 .work/v35-bench/cross-FIa8Z8。证据文件中 channels 数组依次为引用数、有效读数、命令改变人次，coverage 依次为标签、领令人次与轮次分布。

## 推断和未验证范围

技术验收只说明这些公开输入和合成样本满足约定。单表差异不证明战术净收益，未观察到差异也不能据此删除规则。位置正确不保证抵达。仍需由组织者持锁回归 V34 原赛程 1,080 组，并另行组织至少五名独立作者等时上手。目标为至少四名完成 32 支重叠首命中、配额候补、求援生效和个人封口，隐藏行为测试全部正确，记录编译体积和费用。
