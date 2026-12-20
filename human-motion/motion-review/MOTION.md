# 综合动作复核

[左右同步慢放](../../.work/motion-review-6f1bf2a-r2/motion-review.mp4)　[长枪](../../.work/motion-review-6f1bf2a-r2/pike.mp4)　[剑盾与受击](../../.work/motion-review-6f1bf2a-r2/sword.mp4)　[弓箭](../../.work/motion-review-6f1bf2a-r2/release.mp4)　[马背接战](../../.work/motion-review-6f1bf2a-r2/riding.mp4)

左侧沿用上一轮马背接战交付包，右侧为本次综合修订。黄点标画面尖端，青圈标同一时刻的判定尖端。两点重叠时看下方三维距离，显示 0.00 只表示四舍五入。步长 50 ms，镜头在关键时刻定格。低速骑枪近景改看右手相对前臂每 1/16 步的转角。

| 片中位置 | 观察重点 |
| --- | --- |
| 00:00 至 00:16 | 贴身短握、密阵出枪、错列收枪和远刺 |
| 00:16 至 00:28 | 蓝方切入、红方绕盾和已发力的受击出枪 |
| 00:28 至 00:41 | 步弓跑停、右射和移动骑射。松弦及其后 25 ms 各停一次 |
| 00:41 至片尾 | 骑枪侧接、斜向穿越判定开启，低速握枪与马颈近景 |

## 源码核对

- 起点为 `feature/m472-reconstruction` 分支的 `6f1bf2a35adb6b0f2d1f80cbca80493234eeac12`，已有大量未提交及未跟踪内容。按实际工作树开发，无提交或推送。两边[文件指纹](../../.work/motion-review-6f1bf2a-r2/source.json)均可追溯到[上一轮](../../.work/lance-contact-6f1bf2a/source.json)。正式展示包从 `65fc64e71c5a` 到 `0a6cc135b456`，实验 I 从 `a3c0b9dd1711` 到 `96b330524204`。模拟内核 `b0b01af5ae19`、装备 GLB `3734901dd6d9` 保持一致。没有改命中、伤害、策略、判定表或仿真步长。
- [长枪](../../pike-grip.js)从 07 至 09 式的局部手位和尖端取样，按锁定朝向、移握余量及前后排空间还原双手。刚性杆长 3.396 m，握距 0.424 m。盾前短握仍受盾面限制。拒马在保持结束后提前松开手臂引导，远刺回收时抬起枪尖。
- [剑盾](../../sword-shield.js)补入 01 式切入时的细分关键点。擦盾时用腕部绕剑尖转动，刃线离开盾缘，必要时整剑退让。友军后排出枪时收拢盾沿。强制动作号的[采样器](../sword-shield/rig.mjs)重新构造独立的回放历史，保留步态和转向。未开放新的实战动作号。
- [弦与箭](../../bow-release.js)、[手臂](../../company.js)和[显示层](../../art.js)共享松弦后的方向和推弦时长。满弓按动作、速度、偏航取局部参照，保持箭长 689 mm。松手后逐步消化满弓位置和弹道起点的纵向差，避免箭倒退。步弓在近战空间不足时保留原受击后坐，移动取消时停止伸手。
- [骑射与接近信息](../../view-motion.js)按固定历史恢复越过身后的持弓侧，并记录最近接敌对象是否骑乘。[骑枪](../../lance-pose.js)根据接近方向与转向速度提前摆正枪身，锁定后跟随既定朝向。低速时握枪手绕枪尖走弧线，随送臂放低右肘，使用肩部可达范围与马颈余量限制枪位。
- [本轮入口](stage.mjs)只在私有目录中保留 I 组原有的落点高度适配。为复测当前工作树，[受击入口](../hit-response/stage.mjs)及[骑枪入口](../lance-contact/stage.mjs)同步加载展示文件，未修改历史断言、期望值和封存数据。

## 既有实测

[原始待核项](../../combat-lab/converge/MOTION.md)、[贴盾](../short-grip/SHIELD.md)、[剑盾](../sword-shield/MOTION.md)、[离弦](../bow-release/MOTION.md)、[受击](../hit-response/MOTION.md)、[马背接战](../lance-contact/MOTION.md)使用各自当时的资源。这里的旧版列统一重放上轮马背接战的 I 包。参考来自[冻结的 39 条样本](../../.experiments/closing-motion-1797681984761/poses.json)，另加右射、慢骑、斜向穿越等输入。骑枪全套比较读两版各自的修订后轨迹，未将更早的原始骑枪误差当作本轮起点。

## 本轮新实测

Node v26.14.0、Three.js 0.187.0。综合检查共 58 对，逐对核对事件、实验注记和报告签名。W 表示动作结束参考步，射击时为松弦步，T 为首次接触时刻。除角度外下表均为毫米。[完整读数](../../.work/motion-review-6f1bf2a-r2/review.json)　[逐帧数据](../../.work/motion-review-6f1bf2a-r2/tracks.json)　[运行记录](../../.work/motion-review-6f1bf2a-r2/check.log)

| 样本与测量 | 上轮 | 本轮 |
| --- | ---: | ---: |
| 短握 short 首触 | 259.74 | <0.01 |
| 密阵 packed、错列 shiftRow 首触 | 411.47 / 322.78 | 均 <0.01 |
| 后排 lane 第二次出枪、远刺 farPike 首触 | 486.71 / 207.11 | 均 <0.01 |
| 贴盾 closePike 首触 | 3.22 | 3.22 |
| 受击 lateHeavy、bothHeavy 首触 | 288.08 / 290.39 | 2.11 / 2.12 |
| 拒马 braceCav 首触 | 173.75 | 0.02 |
| 01 式五个首触最大值 | 14.92 | <0.01 |
| 正面 01、强制 02 每 1/16 步最大转腕 | 12.91° / 27.41° | 10.68° / 6.48° |
| 步弓跑停两式首步最大值 | 49.07 / 59.83 | 3.61 / 4.07 |
| 右侧骑射松弦时、首步最大值 | 250.50 / 266.03 | 0.42 / 9.45 |
| 左射、绕射首步最大值 | 95.37 / 104.22 | 8.86 / 6.50 |
| 侧接、对步兵冲锋判定开启 | 29.26 / 21.89 | 0.21 / 0.19 |
| 两条斜向穿越判定开启 | 26.12 / 25.64 | 0.89 / 0.48 |
| 低速 point、rushCav 2 每 1/16 步最大转腕 | 16.68° / 28.47° | 13.45° / 12.51° |

- 十个长枪窗口每侧 1,775 帧，按 1/8 步取样。手套、前臂蒙皮三角形到枪杆保守包络最小余量 1.01 mm，双手离轴均小于 0.001 mm。最大相邻转腕由 19.56° 降到 11.78°。1,808 次友盾射线检查中，固定视线遮挡由 28 次降至 0，枪轴与盾相交两版均为 0。友军躯干前方最小保守余量由 60.20 降至 12.99 mm。01 和诊断 02 正面各 257 帧，中心和双刃三条线均未穿盾。
- 18 次射击按 1/32 步跟踪首步，16 次有展开空间的松弦差最大 0.71 mm，首步动态峰值 9.45 mm。近战受击的 pinch 与 lastHit 沿用原交接，松弦差 2.36 mm，首步峰值 45.41 mm。弦仍推箭时全部样本的箭尾距弦小于 0.001 mm，松弦两侧跳变小于 0.007 mm，逐帧前进量均为正。箭离弦后与弦的距离自然增加。
- [39 组骑枪对照](../../.work/motion-review-6f1bf2a-r2/additional.json)保留换边、两条补充穿越、低速各变体及换武器。实验 11,369 帧、正式模拟 5,634 帧，另查换装 1,106 帧。判定开启至首触的最大尖端差由 29.26 降到 1.56 mm，首触最大值保持 1.56 mm。每 1/16 步转腕峰值由 28.47° 降到 16.95°，肘位最大相邻位移由 133.09 降到 131.70 mm。己方马颈等相关网格到枪身与护手包络的最小净距，实验为 27.44 mm，正式模拟为 27.45 mm。换装最小净距 75.06 mm。rushCav 2 在第 34 至 37 步另以 1/128 步复查，共 385 帧，该组净距由 46.90 降至 30.36 mm。
- 24 个[正面接盾变体](../../.work/short-grip-motionreview-639332949665237913/shield.json)含距离和换边，尖端最大差 7.28 mm。判定接触点到画面尖端的最大距离为 43.21 mm，两者测量对象不同。
- [原 48 局](../../.work/motion-review-6f1bf2a-r2/aim/original.log)运行 561,329 步，5,381 次发箭，5,379 次存活发箭，未满足 `actual.measured > 6000`。原脚本退出码为 1。未改 [bow-look.js](../../bow-look.js) 的门槛。另用[扩展样本](../../.work/motion-review-6f1bf2a-r2/aim/extended.json)增加一套对手，按相同断言复查 60 局、660,523 步，6,162 次存活发箭，通过。转身峰值 7.31°，跨越角度边界的接缝误差为 0，存活射手的简化模型箭轴最大误差 0.00006°。全事件角差最大 123.15°，重放定位到计划 0 和 11 换边的两次第 526 步发箭并当步阵亡，朝向字段已回正。这两条未计入存活发箭。此项测的是简化模型，手部与弓弦数据另用上述实际装备复测。
- [成片验证](../../.work/motion-review-6f1bf2a-r2/verified.json)使用无头 Edge 159.0.4402.55 与 FFmpeg 9.1。主片 1,588 帧，52.93 秒，1920 × 1080、30 fps、H.264。主片与四个分段均已逐帧解码，13 个定格均在画幅内。带判定标记的定格读数与独立测量相差小于 0.01 mm。[关键帧总览](../../.work/motion-review-6f1bf2a-r2/review.jpg)

## 复现与回归

在工程根目录执行，保留上轮私有实验副本和原始冻结样本。为避免覆盖证据，复跑时使用新的输出目录。本轮使用 `REVIEW_OUTPUT=motion-review-6f1bf2a-r2`。各专项载入的正式和实验指纹均已核对。源脚本 `look.mjs` 分别记录两次状态，保留原 48 局失败的退出码。

```powershell
$stamp = [DateTime]::UtcNow.Ticks
$env:REVIEW_OUTPUT = "motion-review-$stamp"
$env:LANCE_OUTPUT = "lance-contact-review-$stamp"
$env:HIT_OUTPUT = "hit-response-motionreview-$stamp"
$env:BOW_OUTPUT = "bow-release-motionreview-$stamp"
$env:SWORD_OUTPUT = "sword-shield-motionreview-$stamp"
$env:GRIP_OUTPUT = "short-grip-motionreview-$stamp"
node human-motion/motion-review/check.mjs
node human-motion/motion-review/look.mjs
node human-motion/lance-contact/check.mjs
node human-motion/lance-contact/game.mjs
node human-motion/motion-review/additional.mjs
node human-motion/motion-review/capture.mjs film
node human-motion/motion-review/verify.mjs
```

另外逐项执行下列 10 个入口，退出码均为 0。回归日志放在[综合输出目录](../../.work/motion-review-6f1bf2a-r2)，路径中的斜线替换为短横线并加 `.log` 后缀。受击和中断覆盖 26 对，每侧 215 帧。弓箭专项覆盖 40 次离弦与 6 次中止或未发箭。

```powershell
node human-motion/hit-response/check.mjs
node bow-tests.js
node pose-tests.js
node weapons-check.mjs
node human-motion/riders/check.mjs
node human-motion/arsenal/check.mjs
node human-motion/bow-release/check.mjs
node human-motion/sword-shield/check.mjs
node human-motion/short-grip/shield-check.mjs
node human-motion/short-grip/check.mjs
```

## 推断与边界

手臂引导和 I 组判定参考来自同一套动作，因此接近零的误差只说明这些输入下的几何一致性。02 是强制诊断，五个实战切削首触都为 01。转腕量是相邻采样的局部角差，不能当成人体关节极限。友盾遮挡仅指固定视线，友军距离是保守躯干估计。枪杆与手部、马颈的检查覆盖指定网格及采样时刻，未穷尽所有装备、姿态和采样间隙。受击同时发箭的首步仍受既有连续性约束。未运行完整项目验收、性能压测、策略联赛或重新烘焙判定表。
