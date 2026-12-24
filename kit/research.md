# 公开策略研究资料

V37 沿用完整对照清单。解压至核心包根目录后执行 `node strategy.js compare research/compare-23.json lab23 --jobs 4`。两个示例候选对 12 个内置和 11 个公开历史对手，覆盖六编制和双地形，种子 17。可先加 `--stop-after 2`，再运行 `node strategy.js resume lab23`。历史成绩不参与比较。

解压到 V37 核心目录。在根目录运行 `node strategy.js check research/v27/plans/Gemini.json`。可用 `node strategy.js test examples/basic.json vs27 --against research/v27/plans/Gemini.json --seeds 17` 开始练习。

## 第二届 V30

从 [五方评测报告](v30/REPORT.md) 进入榜表、策略原稿、逐组明细、典型对局、能力分析及升级建议。五家为 Codex、Muse、Grok、Gemini、DeepSeek。

在核心目录运行以下命令可对五份旧稿开展新练习。更换目录名和种子即可另开一批。V37 的新结果单独记录。

```powershell
node strategy.js test examples/basic.json vs30 --against research/v30/plans/Codex.json,research/v30/plans/Muse.json,research/v30/plans/Grok.json,research/v30/plans/Gemini.json,research/v30/plans/DeepSeek.json --seeds 17 --jobs 2
```

## 第一届 V27

v27/ 保留此前 V30 挑战赛公开分发的六份原稿、评测报告、表格与复盘。先看 [报告](v27/REPORT.md) 和 [战术](v27/TACTICS.md)。历史成绩只对应原版本与原输入。此处没有新一届盲测输入。

本目录其余 JSON 为官方策略、诊断对照及模块源码。带 source 的文件先 build。对手策略可能与内置编号相同，避免同一策略重复报名。
