# 静态复盘选例

## 赛事首行

`mounts-v24/sample.json`


replay-static/1.1 · 内部研究 · 仅静态检查，未复算，生成环境未核实

双方身份与行为可能泄露对手信息。禁止用于盲测披露或回流比赛。

原件 1d674a8dd4f4c45eaf5db63ba62e8650859dae8459462dd43443f54a83fe2843 · 39074 字节

筛选 {"row":0}

gale-cup/4 · gale-plan/5 · gale-m4/3 · 12 计分组，反向只有校验戳

参赛者 0 铁壁推进 / 1 双翼奔袭 / 2 离鞍归列
- 全表 双翼奔袭 15 分，胜平负 5/0/3
- 全表 离鞍归列 15 分，胜平负 5/0/3
- 全表 铁壁推进 6 分，胜平负 2/0/6
- /rows/0 · 0 vs 1 · standard · 种子 17 · 右胜 · commander · 929 步 · 原向人伤 3109/4403

---

## OO 左帅

`m43-round1/main/late-3-9-4-OO.json`


replay-static/1.1 · 内部研究 · 仅静态检查，未复算，生成环境未核实

双方身份与行为可能泄露对手信息。禁止用于盲测披露或回流比赛。

原件 e79a4913cb0a166bf4ec62367539a8ac2d7127b62dc7f63e96e6850f944ad51e · 528298 字节

筛选 {"tick":1760,"unit":49}

v10 · 移动 1 · 种子 4 · 保存 2076 · 右胜 · commander · 2076 步

游阵应变 vs 依阵回射 · 208 拍 · 1333 事件

请求 1760–1760 · 实际统计区间 1760–1760 · full · observed
区间内匹配 1

### G 编组反馈

反馈取新组与执行前姿态。目标为均值，不证明个人到位或成阵。

- /decisions/176/groups/2 · t=1760 → 1761 · 队 0 规则 1 列 1 · attack [49] · 目标均值 (13.7685195, -6.6611194) · moving · 凝聚 1 宽 0 到位/接战/受阻 0/0/0 · {"previous":"new","joined":[49],"fresh":{"n":1,"d":1,"value":1}}

---

## DD 左帅

`m43-round1/main/late-3-9-4-DD.json`


replay-static/1.1 · 内部研究 · 仅静态检查，未复算，生成环境未核实

双方身份与行为可能泄露对手信息。禁止用于盲测披露或回流比赛。

原件 80a23bbdc1db6882ce2ded3c032970e77011cf52baed448ef5830880e87c2e55 · 553418 字节

筛选 {"tick":1760,"unit":49}

v10 · 移动 1 · 种子 4 · 保存 2400 · 平局 · timeout · 2400 步

游阵应变 vs 依阵回射 · 240 拍 · 1386 事件

请求 1760–1760 · 实际统计区间 1760–1760 · full · observed
区间内匹配 1

### G 编组反馈

反馈取新组与执行前姿态。目标为均值，不证明个人到位或成阵。

- /decisions/176/groups/2 · t=1760 → 1761 · 队 0 规则 2 列 2 · hold [49] · 目标均值 (-7, -3) · arrived · 凝聚 1 宽 0 到位/接战/受阻 1/0/0 · {"previous":"1750/0/2","continued":true,"joined":[],"retained":[49],"deltaSize":0,"fresh":{"n":0,"d":1,"value":0},"centerDelta":[0,0],"flagsChanged":[]}

---

## DD 两侧节点

`m43-round1/main/late-3-9-4-DD.json`


replay-static/1.1 · 内部研究 · 仅静态检查，未复算，生成环境未核实

双方身份与行为可能泄露对手信息。禁止用于盲测披露或回流比赛。

原件 80a23bbdc1db6882ce2ded3c032970e77011cf52baed448ef5830880e87c2e55 · 553418 字节

筛选 {}

v10 · 移动 1 · 种子 4 · 保存 2400 · 平局 · timeout · 2400 步

游阵应变 vs 依阵回射 · 240 拍 · 1386 事件

### 队 0 · 主帅 49

人员首伤 {"tick":1954,"ref":"/events/1303"} · 坐骑首伤 {"quality":"none","reason":"记录覆盖区间无此事件"}

主帅节点 {"id":49,"hp":104,"mount":13,"mountHP":66,"firstPerson":{"tick":1954,"ref":"/events/1303"},"firstHorse":{"quality":"none","reason":"记录覆盖区间无此事件"},"fall":{"quality":"none","reason":"记录覆盖区间无此事件"},"up":{"quality":"none","reason":"记录覆盖区间无此事件"},"dead":{"quality":"none","reason":"记录覆盖区间无此事件"}}

普通兵剩余 10 · 首次清零 {"quality":"none","reason":"记录覆盖区间无此事件"}

造成实损 人 4597 / 马 776

### 队 1 · 主帅 99

人员首伤 {"tick":1593,"ref":"/events/1228"} · 坐骑首伤 {"tick":1598,"ref":"/events/1230"}

主帅节点 {"id":99,"hp":41,"mount":27,"mountHP":0,"firstPerson":{"tick":1593,"ref":"/events/1228"},"firstHorse":{"tick":1598,"ref":"/events/1230"},"fall":1641,"up":1671,"dead":{"quality":"none","reason":"记录覆盖区间无此事件"}}

普通兵剩余 0 · 首次清零 {"tick":2214,"alive":0,"ref":"/events/1384","remainingSeconds":9.3}

造成实损 人 3927 / 马 759

---

## 枪卫原反馈

`m43-round3/trace/A-GP-73024193-P1-v10.json`


replay-static/1.1 · 内部研究 · 仅静态检查，未复算，生成环境未核实

双方身份与行为可能泄露对手信息。禁止用于盲测披露或回流比赛。

原件 0b13923a4b47ff5c91db7a39e5fa903f191d0ff7d36cf6c7747fe8c4205af2aa · 265878 字节

筛选 {"column":3,"rule":3,"team":0,"tick":260}

v10 · 移动 1 · 种子 73024193 · 保存 636 · 右胜 · commander · 636 步

护卫 GP vs 双翼直追探针 · 64 拍 · 630 事件

请求 260–260 · 实际统计区间 260–260 · full · observed
区间内匹配 1

### G 编组反馈

反馈取新组与执行前姿态。目标为均值，不证明个人到位或成阵。

- /decisions/26/groups/1 · t=260 → 261 · 队 0 规则 3 列 3 · hold [18,19,20,21] · 目标均值 (-26.7828768, -0.1433983) · engaged · 凝聚 0.98271 宽 3.66461 到位/接战/受阻 1/1/0 · {"previous":"250/0/3","continued":true,"joined":[],"retained":[18,19,20,21],"deltaSize":0,"fresh":{"n":0,"d":4,"value":0},"centerDelta":[1.0376899999999978,-0.022260000000000002],"flagsChanged":["engaged","status"]}

---

## 冲击原事件

`m43-round3/trace/A-GP-73024193-P1-v10.json`


replay-static/1.1 · 内部研究 · 仅静态检查，未复算，生成环境未核实

双方身份与行为可能泄露对手信息。禁止用于盲测披露或回流比赛。

原件 0b13923a4b47ff5c91db7a39e5fa903f191d0ff7d36cf6c7747fe8c4205af2aa · 265878 字节

筛选 {"attacker":88,"tick":262,"victim":18}

v10 · 移动 1 · 种子 73024193 · 保存 636 · 右胜 · commander · 636 步

护卫 GP vs 双翼直追探针 · 64 拍 · 630 事件

请求 262–262 · 实际统计区间 262–262 · full · observed
区间内匹配 1

区间命中与伤害 {"person":{"hits":1,"raw":34,"loss":34,"over":0,"proportional":34},"mount":{"hits":0,"raw":0,"loss":0,"over":0,"proportional":0}}

### 事件（原序）

- /events/75 · X · [262,"charge",88,18,34,29.9078046] · person 实损 34，过量 0

---

## 四弓守中命中

`m43-round3/trace/B-O1-73024193-RL-v10.json`


replay-static/1.1 · 内部研究 · 仅静态检查，未复算，生成环境未核实

双方身份与行为可能泄露对手信息。禁止用于盲测披露或回流比赛。

原件 9ed2b5a92a5a460a0a3fc2b70cfb7d484dfced5bf714c2dcfc68f174b3e17b04 · 340240 字节

筛选 {"from":540,"to":542,"victim":50}

v10 · 移动 1 · 种子 73024193 · 保存 1145 · 左胜 · commander · 1145 步

四弓 RL vs 双翼奔袭 · 115 拍 · 1094 事件

请求 540–542 · 实际统计区间 540–542 · full · observed
区间内匹配 3

区间命中与伤害 {"person":{"hits":3,"raw":27,"loss":27,"over":0,"proportional":27},"mount":{"hits":0,"raw":0,"loss":0,"over":0,"proportional":0}}

### 事件（原序）

- /events/582 · X · [540,"cut-block",32,50,9] · person 实损 9，过量 0
- /events/584 · X · [542,"cut-block",34,50,9] · person 实损 9，过量 0
- /events/585 · X · [542,"cut-block",35,50,9] · person 实损 9，过量 0

---

## 四弓换令

`m43-round3/trace/B-O1-73024193-RL-v10.json`


replay-static/1.1 · 内部研究 · 仅静态检查，未复算，生成环境未核实

双方身份与行为可能泄露对手信息。禁止用于盲测披露或回流比赛。

原件 9ed2b5a92a5a460a0a3fc2b70cfb7d484dfced5bf714c2dcfc68f174b3e17b04 · 340240 字节

筛选 {"from":540,"to":550,"unit":32}

v10 · 移动 1 · 种子 73024193 · 保存 1145 · 左胜 · commander · 1145 步

四弓 RL vs 双翼奔袭 · 115 拍 · 1094 事件

请求 540–550 · 实际统计区间 540–550 · full · observed
区间内匹配 2

### G 编组反馈

反馈取新组与执行前姿态。目标为均值，不证明个人到位或成阵。

- /decisions/54/groups/1 · t=540 → 541 · 队 0 规则 0 列 0 · hold [33,34,35,32] · 目标均值 (-13.6, 5.8) · engaged · 凝聚 0.92254 宽 3.07628 到位/接战/受阻 1/1/0 · {"previous":"530/0/0","continued":true,"joined":[],"retained":[32,33,34,35],"deltaSize":0,"fresh":{"n":0,"d":4,"value":0},"centerDelta":[0,0],"flagsChanged":[]}
- /decisions/55/groups/1 · t=550 → 551 · 队 0 规则 3 列 3 · attack [32,33,34,35] · 目标均值 (-12.551586, 5.7288498) · engaged · 凝聚 0.63838 宽 3.07628 到位/接战/受阻 1/1/0 · {"previous":"new","joined":[32,33,34,35],"fresh":{"n":4,"d":4,"value":1}}

---

## 成员 46 离鞍

`m43-round1/main/late-3-9-4-OO.json`


replay-static/1.1 · 内部研究 · 仅静态检查，未复算，生成环境未核实

双方身份与行为可能泄露对手信息。禁止用于盲测披露或回流比赛。

原件 e79a4913cb0a166bf4ec62367539a8ac2d7127b62dc7f63e96e6850f944ad51e · 528298 字节

筛选 {"from":327,"to":327,"unit":46}

v10 · 移动 1 · 种子 4 · 保存 2076 · 右胜 · commander · 2076 步

游阵应变 vs 依阵回射 · 208 拍 · 1333 事件

请求 327–327 · 实际统计区间 327–327 · full · observed
区间内匹配 3，其中成员决策记录 0

### 固定身份 {"id":46,"idx":46,"j":3,"k":4,"role":"rider","team":0,"mount":10,"ref":"/units/46"}

窗口外背景（不计数） {"outsideWindow":true,"tick":320,"team":0,"id":46,"phase":"G","state":"assigned","change":"retained","previous":"310/0/5","instance":"320/0/5","ref":"/decisions/32/groups/5","column":5,"rule":5,"mode":"attack","firstPossible":321}

历史逐步状态 {"quality":"notCollected","reason":"S3/S4 未采集"}

离鞍 {"ref":"/mounts/10/gesture","exit":327,"owner":46,"mount":10,"phase":"X","direct":{"animEnd":332,"pre":6,"aim":86,"charge":false,"buckler":true,"level":0,"prevLevel":0,"look":-1.474837,"oldLook":-1.4734013},"derived":{"source":"S2","precision":"conditional","start":327,"status":"possiblyPending","release":{"quality":"unknown","reason":"原件不足以确定"}}}

窗口造成 {"person":{"hits":0,"raw":0,"loss":0,"over":0,"proportional":0},"mount":{"hits":0,"raw":0,"loss":0,"over":0,"proportional":0}} · 承受 {"person":{"hits":0,"raw":0,"loss":0,"over":0,"proportional":0},"mount":{"hits":1,"raw":18,"loss":7,"over":11,"proportional":7}}

仅保存步 2076（不代表历史窗口） {"hp":0,"dead":524,"cmd":{"id":46,"group":5,"column":37,"ox":0,"oz":0,"mode":"attack","face":0,"target":92,"x":0.2348978,"z":1.8997259,"ignore":2.2,"range":13,"leash":3.3,"pace":2.53}}

截至保存步首次归零 {"person":{"tick":524,"ref":"/events/423"},"mount":{"tick":327,"ref":"/events/231"}}

### 事件（原序）

- /events/231 · X · [327,"cut-mount",86,46,0,null,null,18] · mount 实损 7，过量 11
- /events/232 · X · [327,"mount-down",46]
- /events/233 · X · [327,"unseated",46]

---

## 空窗口

`m43-round3/trace/A-GP-73024193-P1-v10.json`


replay-static/1.1 · 内部研究 · 仅静态检查，未复算，生成环境未核实

双方身份与行为可能泄露对手信息。禁止用于盲测披露或回流比赛。

原件 0b13923a4b47ff5c91db7a39e5fa903f191d0ff7d36cf6c7747fe8c4205af2aa · 265878 字节

筛选 {"from":0,"to":0}

v10 · 移动 1 · 种子 73024193 · 保存 636 · 右胜 · commander · 636 步

护卫 GP vs 双翼直追探针 · 64 拍 · 630 事件

请求 0–0 · 实际统计区间 0–0 · full · none
区间内匹配 0

区间命中与伤害 {"person":{"hits":0,"raw":0,"loss":0,"over":0,"proportional":0},"mount":{"hits":0,"raw":0,"loss":0,"over":0,"proportional":0}}

覆盖区间内无匹配记录

---

## 有发射记录，命中为零

`m43-round1/main/late-3-9-4-OO.json`


replay-static/1.1 · 内部研究 · 仅静态检查，未复算，生成环境未核实

双方身份与行为可能泄露对手信息。禁止用于盲测披露或回流比赛。

原件 e79a4913cb0a166bf4ec62367539a8ac2d7127b62dc7f63e96e6850f944ad51e · 528298 字节

筛选 {"attacker":46,"type":"fire"}

v10 · 移动 1 · 种子 4 · 保存 2076 · 右胜 · commander · 2076 步

游阵应变 vs 依阵回射 · 208 拍 · 1333 事件

请求 0–2076 · 实际统计区间 0–2076 · full · observed
区间内匹配 2

区间命中与伤害 {"person":{"hits":0,"raw":0,"loss":0,"over":0,"proportional":0},"mount":{"hits":0,"raw":0,"loss":0,"over":0,"proportional":0}}

### 事件（原序）

- /events/19 · K · [149,"fire",46,98]
- /events/79 · K · [205,"fire",46,98]

---

## 终局后 unit

`m43-round1/main/late-3-9-4-OO.json`


replay-static/1.1 · 内部研究 · 仅静态检查，未复算，生成环境未核实

双方身份与行为可能泄露对手信息。禁止用于盲测披露或回流比赛。

原件 e79a4913cb0a166bf4ec62367539a8ac2d7127b62dc7f63e96e6850f944ad51e · 528298 字节

筛选 {"from":2077,"to":2080,"unit":46}

v10 · 移动 1 · 种子 4 · 保存 2076 · 右胜 · commander · 2076 步

游阵应变 vs 依阵回射 · 208 拍 · 1333 事件

请求 2077–2080 · 实际统计区间 无 · outside · exited
比赛已结束，超出终局步 2076 · exited

### 固定身份 {"id":46,"idx":46,"j":3,"k":4,"role":"rider","team":0,"mount":10,"ref":"/units/46"}

窗口外背景（不计数） {"quality":"exited","reason":"比赛已结束，超出终局步 2076"}

历史逐步状态 {"quality":"notCollected","reason":"S3/S4 未采集"}

离鞍 {"quality":"exited","reason":"比赛已结束，超出终局步 2076"}

窗口造成 {"quality":"exited","reason":"比赛已结束，超出终局步 2076"} · 承受 {"quality":"exited","reason":"比赛已结束，超出终局步 2076"}

仅保存步 2076（不代表历史窗口） {"hp":0,"dead":524,"cmd":{"id":46,"group":5,"column":37,"ox":0,"oz":0,"mode":"attack","face":0,"target":92,"x":0.2348978,"z":1.8997259,"ignore":2.2,"range":13,"leash":3.3,"pace":2.53}}

截至保存步首次归零 {"person":{"tick":524,"ref":"/events/423"},"mount":{"tick":327,"ref":"/events/231"}}

---

## 终局后 events

`m43-round1/main/late-3-9-4-OO.json`


replay-static/1.1 · 内部研究 · 仅静态检查，未复算，生成环境未核实

双方身份与行为可能泄露对手信息。禁止用于盲测披露或回流比赛。

原件 e79a4913cb0a166bf4ec62367539a8ac2d7127b62dc7f63e96e6850f944ad51e · 528298 字节

筛选 {"from":2077,"to":2080}

v10 · 移动 1 · 种子 4 · 保存 2076 · 右胜 · commander · 2076 步

游阵应变 vs 依阵回射 · 208 拍 · 1333 事件

请求 2077–2080 · 实际统计区间 无 · outside · exited
比赛已结束，超出终局步 2076 · exited

区间命中与伤害 {"quality":"exited","reason":"比赛已结束，超出终局步 2076"}

---

## 终局后 group

`m43-round1/main/late-3-9-4-OO.json`


replay-static/1.1 · 内部研究 · 仅静态检查，未复算，生成环境未核实

双方身份与行为可能泄露对手信息。禁止用于盲测披露或回流比赛。

原件 e79a4913cb0a166bf4ec62367539a8ac2d7127b62dc7f63e96e6850f944ad51e · 528298 字节

筛选 {"from":2077,"to":2080}

v10 · 移动 1 · 种子 4 · 保存 2076 · 右胜 · commander · 2076 步

游阵应变 vs 依阵回射 · 208 拍 · 1333 事件

请求 2077–2080 · 实际统计区间 无 · outside · exited
比赛已结束，超出终局步 2076 · exited

### G 编组反馈

反馈取新组与执行前姿态。目标为均值，不证明个人到位或成阵。


---

## 跨终局 unit

`m43-round1/main/late-3-9-4-OO.json`


replay-static/1.1 · 内部研究 · 仅静态检查，未复算，生成环境未核实

双方身份与行为可能泄露对手信息。禁止用于盲测披露或回流比赛。

原件 e79a4913cb0a166bf4ec62367539a8ac2d7127b62dc7f63e96e6850f944ad51e · 528298 字节

筛选 {"from":2075,"to":2078,"unit":46}

v10 · 移动 1 · 种子 4 · 保存 2076 · 右胜 · commander · 2076 步

游阵应变 vs 依阵回射 · 208 拍 · 1333 事件

请求 2075–2078 · 实际统计区间 2075–2076 · partial · partial
区间内匹配 0，其中成员决策记录 0
比赛已结束，超出终局步 2076 · exited

### 固定身份 {"id":46,"idx":46,"j":3,"k":4,"role":"rider","team":0,"mount":10,"ref":"/units/46"}

窗口外背景（不计数） {"quality":"exited","reason":"窗口前已阵亡","outsideWindow":true,"tick":524,"ref":"/events/424"}

历史逐步状态 {"quality":"notCollected","reason":"S3/S4 未采集"}

离鞍 {"quality":"exited","reason":"比赛已结束，超出终局步 2076"}

窗口造成 {"person":{"hits":0,"raw":0,"loss":0,"over":0,"proportional":0},"mount":{"hits":0,"raw":0,"loss":0,"over":0,"proportional":0}} · 承受 {"person":{"hits":0,"raw":0,"loss":0,"over":0,"proportional":0},"mount":{"hits":0,"raw":0,"loss":0,"over":0,"proportional":0}}

仅保存步 2076（不代表历史窗口） {"hp":0,"dead":524,"cmd":{"id":46,"group":5,"column":37,"ox":0,"oz":0,"mode":"attack","face":0,"target":92,"x":0.2348978,"z":1.8997259,"ignore":2.2,"range":13,"leash":3.3,"pace":2.53}}

截至保存步首次归零 {"person":{"tick":524,"ref":"/events/423"},"mount":{"tick":327,"ref":"/events/231"}}

---

## 跨终局 events

`m43-round1/main/late-3-9-4-OO.json`


replay-static/1.1 · 内部研究 · 仅静态检查，未复算，生成环境未核实

双方身份与行为可能泄露对手信息。禁止用于盲测披露或回流比赛。

原件 e79a4913cb0a166bf4ec62367539a8ac2d7127b62dc7f63e96e6850f944ad51e · 528298 字节

筛选 {"from":2075,"to":2078}

v10 · 移动 1 · 种子 4 · 保存 2076 · 右胜 · commander · 2076 步

游阵应变 vs 依阵回射 · 208 拍 · 1333 事件

请求 2075–2078 · 实际统计区间 2075–2076 · partial · partial
区间内匹配 4
比赛已结束，超出终局步 2076 · exited

区间命中与伤害 {"person":{"hits":1,"raw":14,"loss":6,"over":8,"proportional":6},"mount":{"hits":0,"raw":0,"loss":0,"over":0,"proportional":0}}

### 事件（原序）

- /events/1329 · X · [2076,"cut",82,49,14] · person 实损 6，过量 8
- /events/1330 · X · [2076,"mount-loose",49]
- /events/1331 · X · [2076,"death",49]
- /events/1332 · X · [2076,"end",1,"commander"]

---

## 跨终局 group

`m43-round1/main/late-3-9-4-OO.json`


replay-static/1.1 · 内部研究 · 仅静态检查，未复算，生成环境未核实

双方身份与行为可能泄露对手信息。禁止用于盲测披露或回流比赛。

原件 e79a4913cb0a166bf4ec62367539a8ac2d7127b62dc7f63e96e6850f944ad51e · 528298 字节

筛选 {"from":2075,"to":2078}

v10 · 移动 1 · 种子 4 · 保存 2076 · 右胜 · commander · 2076 步

游阵应变 vs 依阵回射 · 208 拍 · 1333 事件

请求 2075–2078 · 实际统计区间 2075–2076 · partial · partial
区间内匹配 0
比赛已结束，超出终局步 2076 · exited

### G 编组反馈

反馈取新组与执行前姿态。目标为均值，不证明个人到位或成阵。


---

## 决策拍与首次可能执行分开

`m43-round1/main/late-3-9-4-OO.json`


replay-static/1.1 · 内部研究 · 仅静态检查，未复算，生成环境未核实

双方身份与行为可能泄露对手信息。禁止用于盲测披露或回流比赛。

原件 e79a4913cb0a166bf4ec62367539a8ac2d7127b62dc7f63e96e6850f944ad51e · 528298 字节

筛选 {"tick":330,"unit":46}

v10 · 移动 1 · 种子 4 · 保存 2076 · 右胜 · commander · 2076 步

游阵应变 vs 依阵回射 · 208 拍 · 1333 事件

请求 330–330 · 实际统计区间 330–330 · full · observed
区间内匹配 1，其中成员决策记录 1

### 固定身份 {"id":46,"idx":46,"j":3,"k":4,"role":"rider","team":0,"mount":10,"ref":"/units/46"}

窗口外背景（不计数） {"outsideWindow":true,"tick":320,"team":0,"id":46,"phase":"G","state":"assigned","change":"retained","previous":"310/0/5","instance":"320/0/5","ref":"/decisions/32/groups/5","column":5,"rule":5,"mode":"attack","firstPossible":321}

历史逐步状态 {"quality":"notCollected","reason":"S3/S4 未采集"}

离鞍 {"quality":"none","reason":"记录覆盖区间无此事件"}

窗口造成 {"person":{"hits":0,"raw":0,"loss":0,"over":0,"proportional":0},"mount":{"hits":0,"raw":0,"loss":0,"over":0,"proportional":0}} · 承受 {"person":{"hits":0,"raw":0,"loss":0,"over":0,"proportional":0},"mount":{"hits":0,"raw":0,"loss":0,"over":0,"proportional":0}}

仅保存步 2076（不代表历史窗口） {"hp":0,"dead":524,"cmd":{"id":46,"group":5,"column":37,"ox":0,"oz":0,"mode":"attack","face":0,"target":92,"x":0.2348978,"z":1.8997259,"ignore":2.2,"range":13,"leash":3.3,"pace":2.53}}

截至保存步首次归零 {"person":{"tick":524,"ref":"/events/423"},"mount":{"tick":327,"ref":"/events/231"}}
- /decisions/33/groups/6 · t=330 columnChanged attack 37
