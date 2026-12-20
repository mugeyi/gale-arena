# 《将弈》v27 外部 AI 实战评测

[给独立作者的完整口令](PROMPT.md) · [原版开发包](Gale-Strategy-Kit-v27-CombatV2-r1.zip) · [冻结源码](https://github.com/mugeyi/gale-arena/tree/f010346ff62ac23cb40ebe136b24653d86285c7d) · [路线图的 M2 外部策略要求](https://github.com/mugeyi/gale-arena/blob/f010346ff62ac23cb40ebe136b24653d86285c7d/ROADMAP.md)

本目录给 M2 外部策略验收提供实战工具。内置策略、自制陪练与流程演练均单独记录。正式结论需要独立作者回传。向每个作者发同一套材料，参赛稿和赛果由组织者分开保管，避免给后来的作者透露之前的方案。

## 转发与自测

发给作者 `PROMPT.md`、原 ZIP、`evaluate.mjs`、`trace.mjs` 和本页即可。若作者没有私有仓库权限，仍可完整离线开发。包中包含接口文档、编译器、联赛和战斗 V2 的实现。原版 ZIP 的 SHA-256 为 `085812ce7f22d8e29d898e0628d17648fb5ddc20a302ed06fa9e8b284d7684fe`。解压到同级的 `kit` 子目录，使用 Node.js 24.2 及以上，建议与组织者统一。以下命令在 `kit` 内运行。脚本会核对原包清单和各文件指纹，另存策略请使用新文件名。

```powershell
node --version
node strategy.js check example.json
node cup.js check example.json
node ../evaluate.mjs quick ../quick example.json 17
node ../evaluate.mjs trial ../trial example.json 17,19
```

- `quick` 只对内置 1，用均衡编制试两种地形。`trial` 对全部 12 个内置策略，每个种子 144 组、288 场。输出目录必须是新目录，最后一项为 1 至 64 个不同开发种子，用英文逗号分隔。示例中的 `example.json` 换成自己的正式文件。默认并发最多 8 个工作线程，内存紧张时可先设置 `$env:GALE_WORKERS=2`。
- `summary.json` 记录原包、内核、评测脚本、环境、种子、每个参赛项的原字节哈希和策略 ID，以及总分、各编制、地形、对手成绩。编号按 `players` 从 1 开始，赛果按分数排序。开发赛只比较自己的方案和各对手，不能把陪练的总分当完整联赛排名。
- 每个对手组合和地形输出一份原生赛事文件，保留双方策略、每组两场状态与事件指纹。原包的 `pair` 实际跑红蓝两场并检查旋转对称，积分按组只记一次。复算、提取战报和诊断命令如下。

```powershell
node cup.js verify ../quick/cup-1-2-standard.json
node cup.js replay ../quick/cup-1-2-standard.json 1 ../red.json
node cup.js replay ../quick/cup-1-2-standard.json 1 ../blue.json --swap
node ../trace.mjs ../quick/cup-1-2-standard.json 1 36 0 10
node ../trace.mjs ../quick/cup-1-2-slopes.json 1 86 0 10 --swap
```

`trace.mjs` 接受 v27 赛事文件、从 1 开始的组号、场上单位 ID、起止步和可选的换边开关。按原来的种子、编制、坡地设置先复算指定一场，核对终局状态再逐步打印命令、实际目标及相关事件。换边后同一选手的单位 ID 变化 50。仅做单场追踪时不会验证总成绩，整赛以 `cup.js verify` 为准。

## 组织者封存与正式对赛

1. 分开发送任务，作者独立开发。先核对各方承诺的文件 SHA-256、策略 ID 和开发种子。与调参者有接触的对手归入探索赛。早期外部策略应先在 v27 复核兼容性和来源。收稿时只接收数据，勿在裁判环境运行外来代码或安装作者依赖。
2. 取得各方冻结的正式策略，核对字节与事先提交的指纹。将各方探索、调参及自测种子的并集写入 `../excluded.json`，例如 `[17,19,382]`。漏报的种子无法自动发现。把收稿、封存和结果目录放在仓库之外，或放入本地忽略目录。由独立组织者保存一份封存哈希。
3. `seal` 接受 2 至 16 份独立策略。按原包校验重名、重复、格式和成本，保存原字节，再从排除清单之外随机抽取三个不同的 32 位种子，记录于 `lock.json`。所有对手组合共用这三个种子。不要在看到结果后重新抽取。`run` 的第二个参数须使用首次封存打印的 64 位哈希，复核环境、清单及原文件后再开赛。

```powershell
node cup.js check ../A.json ../B.json
node ../evaluate.mjs seal ../locked ../excluded.json ../A.json ../B.json
node ../evaluate.mjs run ../locked <首次封存的哈希> ../results
```

以上尖括号及文字替换成实际哈希。每对作者共 6 个同编制 × 2 种地形 × 3 个新种子，即 36 组、72 场，胜 3 平 1 负 0，积分相同并列。分别保留原包、`locked` 全目录、`results` 全目录和运行环境。赛事含参赛策略，需在解封前隔离。用前述 `cup.js replay` 可导出任意一场的独立战报。若运行中断，可用原封存清单和全新输出目录重跑。

## 限制反馈与回归

作者请单列反馈，按复现输入、期望行为、实际结果、替代方法和代价描述。记录成本、剩余额度、受影响的兵种和具体局面。组织者按工具、接口、战斗规则、策略选择分开复核，保留反例和对照。单个失败样本不能直接证明需要改规则。

附带的[流程演练记录](check.json)使用两份公开示例，记录脚本、环境、赛程、指纹及分项成绩。随机种子在每次封存时重新抽取，重跑测试时胜负可能不同。取得 `test.mjs` 后，在原包目录可运行 `node ../test.mjs ../self-test --full`。测试用公开示例验证封存、负例、两种地形、换边和复算，不读取真实参赛者。省略 `--full` 只跑快速检查。
