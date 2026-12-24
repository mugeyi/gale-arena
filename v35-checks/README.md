# V35 策略实验与验证记录

起始版本 main 744b38952c1cbbd83b3f95acae1dbaf7e5457705，工作树干净。专项分支 codex/v35-strategy-lab。命令使用 Windows x64、Node v26.14.0、PowerShell。结果及内核、工具、清单和 ZIP 的 SHA-256 见 [evidence.json](evidence.json)。本地完整结果在 .work/v35-bench/ 和本次测试创建的独立目录。

## 源码核对

- V34 Complete r1 与本轮起始源码的战斗依赖树只在 sim.js 不同。744b389 已将 separate 的全量双循环改为横轴排序后按邻近范围检查，每对累加相反的整数修正。V35 继承主工程现状，不改战斗判定。内核从 49eef4ec… 变为 293f9311…，不能跨环境复用缓存。
- [compare.js](../strategy/compare.js) 负责冻结、切片、结果对齐和取样。[evaluate.js](../strategy/evaluate.js) 的每个分片沿用 test 的原件和双向缓存，调用原生 pair 与 mirror。只检查完好分组，拒绝损坏数据。报告进入 [trace.js](../strategy/trace.js) 前不模拟。新字段仅进入场外文件。
- [种子记录](../strategy/seeds.js) 通过环境变量开启。记录请求中的全部种子，含中断预留。官方工具以外的运行和独立性仍需作者及组织者核对。

## 既有实测

V34 第三届为五家六稿技术赛。原始 1,080 组仅由组织者保管。本版复用公开示例与 V27、V30 已公开的 11 稿，未读取第三届隐藏原稿或签值，不把技术赛转为严格盲测。

## 本轮新实测

|检查|实际结果|
|---|---|
|V34 手动 15+8 分批与 V35 自动分片|各 552 组、1,104 场。双方输入、策略 ID、成本、赛果、双方状态与有序事件指纹以及逐组统计全部一致。首次停在 1 组，恢复复用 1 组并计算 551 组。|
|跨目录复用|从完整 ZIP 重解压，候选、对手、编制及地形反序，552 组全部复用，新增模拟 0。强制切换基准后分差反号。按要求抽取 1 个退化条件，核对两稿覆盖和复盘参数，单独计重演。|
|分组验证|同输入的内置对手、两届历史对手与合成反馈策略各一对。V34 test 六编制、双地形、17 和 19，V35 逐杯 cup verify 共 6 杯 72 组。另核对 12 个单场 --field 的同向状态及事件指纹，全部可恢复。|
|故障与恢复|9 类非法清单，换稿、换对手、换签顺序、换编制、跨用途、环境声明变化、损坏原件、编译产物、分组校验错误均有负例。8 组删除 1 组后报告缺失并撤榜，恢复只补该组。汇总文件移出后重建相同。65 枚种子拆两批，只跑 1 组，检查其余 64 组待补。|
|核心和开发包|npm.cmd test、npm.cmd run test:kit、npm.cmd run test:v35 通过。核心包 83 文件含 7 个可检查策略样例（含文档示例），8 条续演路径，旧版输入拒绝。三包与合并包逐文件核对，研究扩展只含公开资料。|
|用种与诊断|短检查成本分项守恒。profile 的 17、比较用种和外部 JSON 合并去重。检查 2400 步前越界、未知编制、来源文件移走后的独立恢复和采样范围。|

### 候选对照

12 个内置、11 份公开稿、六编制、两地形、公开种子 17。满分各 828。近卫斜阵 21 胜 76 平 179 负积 139，截锋 91 胜 104 平 81 负积 377。相同条件 276 个，改善 130、持平 139、退化 7。比如对铁壁推进的均衡平地从胜降为平。新稿总分占优仍应单查退化原因。

[单参数例子](../kit/optimize.mjs) 复用 8 组练习结果，新增 16 组，对原始 15 秒出击和 8、22 秒两个挑战稿分别得 6、14、8 分。先保存选稿，再把 8 秒稿编译后换对手和种子测试 16 组。留出集原稿 16 分、挑战稿 15 分，1 改善、2 退化、5 持平。演示以冻结的新输入检验单项调整，不将结果外推到其他比赛。

### 性能与资源

同机、同一 V35 包、每轮两个候选各对两个内置对手，均衡平地、种子 17、两个工作线程。比较直接调用两次 evaluate 与一次 compare，交替先后顺序各跑三轮。每轮四组全部真实计算，未启用覆盖重演。两次测量的 12 份结果摘要哈希相同。

|运行条件|手工中位|自动中位|差异|
|---|---:|---:|---:|
|与其他回归及调参工作部分重叠|12.685 秒|15.939 秒|+25.65%|
|其他本轮任务结束后，单独运行相同脚本|9.988 秒|9.963 秒|−0.25%|

单独运行达到额外耗时不超过 10% 的建议线。该轮每条路径约 0.40 组/秒，六个进程最高峰值 RSS 为 361,172 KiB。手工结果目录合计 52,843 字节，自动目录含冻结记录和汇总为 65,208 字节。并行负载下超过目标，不能据此承诺繁忙机器的上界。大样本 V34 手工用时 668.7 秒，V35 补算 551 组用时 514.535 秒，内核、并发负载和计时范围不同，不用两者推算加速比。跨实验换序复用本次用时 6.986 秒，不包含之后主动请求的覆盖追踪和逐稿复盘。

## 复跑

先按根目录 [KIT.md](../KIT.md) 准备包。大样本另需 V34 完整 ZIP。研究扩展可从已解压的原版 V34 Complete r1 的 research 目录读取，打包器将按公开白名单逐字节核验。所有实验目录选择未使用的新路径，ZIP 构建拒绝覆盖已有文件。

```powershell
npm.cmd test
npm.cmd run test:v35
./build-kit.ps1
./build-kit.ps1 -Kind arena
$prior = New-Item -ItemType Directory -Path (Join-Path '.work' ('public-' + [guid]::NewGuid()))
tar -xf Gale-Strategy-Kit-v34-Complete-r1.zip -C $prior.FullName
./build-kit.ps1 -Kind research -ArchiveDir (Join-Path $prior.FullName 'Gale-V34-AI-Challenge/research')
npm.cmd run test:kit
node v35-checks/release.mjs
npm.cmd run test:v35:bench -- .work/fresh35
node v35-checks/regression.mjs .work/fresh35
node v35-checks/reorder.mjs .work/fresh35
node v35-checks/timing.mjs .work/fresh35/kit
$script = (Resolve-Path kit/optimize.mjs).Path
Push-Location .work/fresh35/kit
try { node $script ../tuning ../automatic } finally { Pop-Location }
```

本地本轮的旧包基线用等价的手工四批命令先跑，随后创建首组断点，执行 bench.mjs .work/v35-bench resume 和 verify。脚本的 run 模式从两代原包重建相同输入，默认 14 个工作线程，可用 GALE_WORKERS 调整。另用 release.mjs 从实际 ZIP 复核直接分发的文件与清单。旧 v34-checks 的验收记录与旧内核预期保留在原版本。

## 推断和未验证边界

对照只证明固定输入上的一致性。未验证全体旧战报、所有设备耗时、五家等时上手和本届封存赛的跨版本复算。独立复测目标仍为至少五家中的四家完成比较、恢复和退化定位，人工操作中位用时相对旧流程减少 30%。等待组织者原锁复核时仍按本地技术验收记录，M2 不结项。
