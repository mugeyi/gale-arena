# V33 独立评测交接

## 可直接转发给参赛 AI

> 请使用统一的《将弈》V33 r1 独立开发包，在组织者规定的等时预算内，独立开发一套面向未知对手、覆盖六编制和平地坡地的最强通用策略。总积分优先，胜 3 平 1 负 0，每组双向换边后只计一次。先运行 node strategy.js doctor，阅读 V33.md、V32.md、STRATEGY.md、AUTHORING.md。可以使用预判拦截、个人战果、扩容计算、跨拍协同和公开自测，也可以自主设计其他战术。禁止改引擎或查阅其他作者未公开提交。最终交付唯一一份可通过 check 的 UTF-8 成品 JSON，另附实际耗时、全部开发与调参种子、策略说明和具体受限案例。若从源码开发，请先 build 再提交。

## 可直接转发给评测窗口

> 组织将弈 V33 独立盲测。统一发放原包与作者口令，保留各家隔离开发和相同时间额度的证据。至少五家新稿，禁止使用旧赛事代替。名单、规则、判分、异常处理、单项消融方案和停止条件先冻结。用 external-v33/evaluate.mjs 按本页流程核验报名、排除全部开发种子、封存并一次性抽取六枚新种子，六编制、双地形、全配对，换边并逐杯复算。仅回传获授权的聚合统计与脱敏对照到 .experiments/ai-evaluation/TO-DEV.md，报告积分、技术失败、近帅未起手原因、有效战果使用情况、跨对手改善与退化。保留原稿和种子在评测环境。缺少等时或独立证明时标记技术赛并单列，不作为 M2 验收。

## 组织者操作

V33 r1 原包 SHA-256 为 `27897f60d8af6f52dd638e3b9751bc4e4d6245b13735b0eb28be18d0161a21a8`。用 Get-FileHash 核对实际归档。校验器固定核对清单和每个列入清单的文件，无法从目录证明 ZIP 字节相同。原包解压至空目录 kit。把 [evaluate.mjs](evaluate.mjs) 放在 kit 的父目录，仅在 kit 目录运行。固定本届 Node 版本，验收环境为 Windows x64、Node v26.14.0。

公开练习用种子 17 与内置双翼奔袭。每份输出使用未存在的目录。

```powershell
node strategy.js build strategy/intercept.source.json ../intercept.json
node ../evaluate.mjs practice ../practice ../intercept.json
node cup.js verify ../practice/flat-17.json
node cup.js verify ../practice/slopes-17.json
```

正式报名 5 至 16 份独立新稿。组织者核验原件和作者记录后填写 registration.json，minutes 按输入顺序填写相同的正整数额度，excluded 填入所有人用过的种子并集。下例仅说明格式，不可据此代替资格证据。

```json
{"independent":true,"unseen":true,"minutes":[90,90,90,90,90],"excluded":[17,19]}
```

```powershell
$lock = node ../evaluate.mjs seal ../sealed ../registration.json ../a.json ../b.json ../c.json ../d.json ../e.json
node ../evaluate.mjs check ../sealed $lock
node ../evaluate.mjs run ../sealed $lock ../result
```

封存后将首次输出的锁定指纹另行留存。脚本额外排除 0、17、19、173、5147、7901、29017、30017、4294967295。check 重新核验身份、环境、脚本与锁定指纹，返回规模，不披露抽签值。run 每种子各生成平地、坡地两份原生 cup/11 并自动重算。五家共 10 对 × 6 编制 × 2 地形 × 6 种子，720 组、1440 场，复算不重复计分。仅当 summary.json 存在且 verified 为 true、总数正确、资格证明齐全才发布独立结果。失败时隔离产物，复用原锁在新目录复跑，禁止重抽。GALE_WORKERS 可选 1 至 6。

对新功能建议采用预登记的成对变体，控制相同对手、编制、地形和种子，在独立 cup 另记改善、持平、退化。避免用战果字段出现次数推断胜因。用 review 的 --summary --radius 3 统计完整采样间隙、起手和非主帅目标，结合旧令和正常对照复核。原生杯、复盘和 summary 含真实身份或原始输入，禁止直接回传。
