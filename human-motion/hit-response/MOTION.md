# 受击过渡复核

[新旧慢放](../../.work/hit-response-6f1bf2a/hit-response.mp4) · [撤弦与收枪](../../.work/hit-response-6f1bf2a/interruption.mp4) · [锁定反击与接盾](../../.work/hit-response-6f1bf2a/response.mp4) · [离弦前一步与同一步](../../.work/hit-response-6f1bf2a/release.mp4) · [24 帧总览](../../.work/hit-response-6f1bf2a/review.jpg)

左侧为上轮离弦版，右侧为本轮动作。两边在同一镜头内使用同一规则、同一输入、同一时间和相机。横条显示指定上身动作层的实际权重。单人特写先完成所有单位的姿态与接触解算，再隐藏其他人。

| 片中起点 | 输入与观察对象 | 观察时刻 |
| --- | --- | --- |
| 0.00 秒 | drawHit · I · 0 号 | 第 13 步取消，第 15 步看箭尾与弦 |
| 4.60 秒 | earlyHeavy · I · 3 号 | 骑兵于第 74 步撞入 |
| 7.90 秒 | earlyHeavy · I · 3 号 | 11.20 秒定格第 78 步，圈出枪尖 |
| 13.33 秒 | lateHeavy · I · 3 号 | 第 73 步已锁定，第 76 步仍能刺出 |
| 18.27 秒 | softHit · H · 0 号 | 第 7 步格挡，第 11 步还击 |
| 23.20 秒 | pinch · oldBreak · 0 号 | 第 14 步撤射，右手带箭下放 |
| 27.13 秒 | pinch · I · 0 号 | 相同输入换用 I 规则，保留第 15 步一箭 |
| 31.07 秒 | lastHit · I · 0 号 | 第 15 步同一步发箭与受击 |

## 源码核对

从 `feature/m472-reconstruction` 的 `6f1bf2a35adb6b0f2d1f80cbca80493234eeac12` 开始，原工作树已有未提交改动，分支领先远端跟踪分支 12 个提交。本轮未提交、未推送。对照为[上一轮封存包](../../.work/bow-release-6f1bf2a/source.json)，正式资源 `e6508c6ff1ec → cdfdee0d6225`，实验资源 `0fb5a93b3bfd → 70bc98df6f45`。模拟内核 `b0b01af5ae19` 与动作 GLB `3734901dd6d9` 均未变。[完整文件指纹](../../.work/hit-response-6f1bf2a/source.json)

- [view-motion.js](../../view-motion.js) 在固定步历史保留前摇和最近受击步。步兵前一拍仍在起手、未到出手时间、下一拍受伤且动作已撤销时，以撤销步为衰减起点。普通移动撤销沿用原路径。
- [art.js](../../art.js) 和 [company.js](../../company.js) 在受击点停住被撤销的出手进度，步弓用四步收回，前两步把箭尾带回静弦，后两步右肘外落、箭随手下放。已承诺的出手保留原进度，单独混入上身受击或格挡，射出的箭在离弦首步结束后才叠加新受击层。未创建飞箭或改写事件。
- [pike-grip.js](../../pike-grip.js) 先沿同一根枪轴收枪，再解双手，3.5 步内解除中断动作。锁定突刺的高度取自受击混入前的动作。[sword-shield.js](../../sword-shield.js) 在出剑时让持盾肩臂受压回弹，抬住盾沿。未改战斗判定、技能规则、伤害、装备、模型或历史期望。
- [测试观察器](../sword-shield/rig.mjs) 允许显式选规则，并返回带飞行末段的显示帧。同步了前两轮暂存脚本对长枪和剑盾模块的依赖。实验包沿用原试验动作映射和落点高度适配。

## 既有实测

[第八轮交接第 4 项](../../combat-lab/converge/MOTION.md) 记录了第 13 步拉弓中断后 18 层残留，以及第 74 步重击打断后到第 78 步仍出现 09 层。交接中的资源指纹与本次左侧基线不同。下列对比用上轮离弦版重新采样。

## 本轮新实测

Windows、Node v26.14.0、Three.js 0.187.0。以每步 50 ms、每步 16 份采样，受击前 2 步到后 10 步，附加 11 个整数边界两侧各 0.00001 步的读数。每侧 215 个时点，另做乱序回放。坐标单位为米，Y 向上。位移按实际绘制的世界坐标，盾面前后位移按单位局部 X 轴。手指位置取 WeaponR 挂点，前臂距离以肘到手的 5 个点到骨盆与头部连线的最小值估计。

[实验记录](../../.work/hit-response-6f1bf2a/tracks.json)覆盖 13 组输入和换边，共 26 对，输入、事件、记录与赛果签名逐对一致。抽查重定位的头、双手、肘、武器、盾及弦上点与顺序回放一致。

| 观察项 | 上版 | 新版 |
| --- | --- | --- |
| drawHit 撤射后松弦层峰值 | 10.02% | 0，未发箭 |
| pinch 在 oldBreak 下撤射后的松弦层峰值 | 42.97% | 0，未发箭 |
| drawHit 双手跨整数步最大跳变 | 83.38 mm | 0.012 mm |
| earlyHeavy 第 78 步 09 层权重 | 85% | 0，第 74 步起由 42.4% 逐渐退出 |
| earlyHeavy 第 78 步两侧枪尖跳变 | 503.48 mm | 0.003 mm |
| softHit 在 H 下出剑期间格挡层峰值 | 0 | 26% |
| pinch 及 lastHit 在 I 下第 15 步 | 各发 1 箭 | 各发 1 箭，画面无重复箭 |

两次撤弦在前两步内的箭尾与弦交点、持箭期间的箭尾与右手挂点均相差不到 0.1 mm。受击后第 1 到 3 步，正向两例前臂到躯干中线的最小距离分别约 215 和 208 mm。第 15 步正常离弦的两个场景从松指到 +0.625 步的箭尾弦距均低于 0.1 mm，前后各一步箭尖轨迹与上版差小于 0.1 mm。飞箭统计使用显示帧，包括结算前的最后一段插值。主动移动取消的 abort 与上版逐样本一致。

lateHeavy 的反击仍在第 76 步，枪尖此时与上版相差 1.62 mm。bothHeavy 在第 74 步同时受击与反击，枪尖相差 0 mm。两手与枪杆对应握点全程相差小于 0.1 mm。softHit 的 H 组在受压 1.5 步后盾心后移约 133 mm，到受压后第 4 步回弹约 128 mm。I 组同输入第 8 步为未格挡命中，另测了 duel、front 和 bow 的实际格挡。

[正式规则对照](../../.work/hit-response-6f1bf2a/game.json)独立运行了 11 对输入，各 177 个时点。新旧正式规则事件和赛果一致，飞箭数与飞行中的箭尖位置一致。正式规则下 drawHit 在第 11 步受击、第 15 步发箭，earlyHeavy 在第 74 步受击、第 80 步出手。片中撤销时刻来自实验规则。

### 运行与证据

在仓库根目录设置 `$env:HIT_OUTPUT='hit-response-6f1bf2a'` 后执行以下入口。重跑请改用新的 `hit-response-` 前缀目录并保持相同环境变量，以免覆盖封存证据。

- `node human-motion/hit-response/check.mjs` 验证实验输入。[采样脚本](check.mjs)
- `node human-motion/hit-response/capture.mjs` 抽检机位，`node human-motion/hit-response/capture.mjs film` 编码成片。[镜头与时间戳](../../.work/hit-response-6f1bf2a/film.json)
- `node human-motion/hit-response/game.mjs` 复原上轮正式资源并核对两组正式游戏表现。[正式规则脚本](game.mjs)
- 另以 `node` 运行 [bow-tests.js](../../.work/hit-response-6f1bf2a/bow-tests.js.log)、[pose-tests.js](../../.work/hit-response-6f1bf2a/pose-tests.js.log)、[weapons-check.mjs](../../.work/hit-response-6f1bf2a/weapons-check.mjs.log) 和 human-motion 下的 [riders/check.mjs](../../.work/hit-response-6f1bf2a/human-motion-riders-check.mjs.log)、[arsenal/check.mjs](../../.work/hit-response-6f1bf2a/human-motion-arsenal-check.mjs.log)、[bow-release/check.mjs](../../.work/hit-response-6f1bf2a/human-motion-bow-release-check.mjs.log)、[sword-shield/check.mjs](../../.work/hit-response-6f1bf2a/human-motion-sword-shield-check.mjs.log)、[short-grip/shield-check.mjs](../../.work/hit-response-6f1bf2a/human-motion-short-grip-shield-check.mjs.log)、[short-grip/check.mjs](../../.work/hit-response-6f1bf2a/human-motion-short-grip-check.mjs.log)，均退出 0，专项写入独立目录。
- Edge 159.0.4402.55、RTX 3060 Laptop、FFmpeg 9.1。主片 H.264、1920×1080、30 帧每秒、1072 帧，含定格约 35.73 秒。主片和三个分段经 ffprobe 检查及 `ffmpeg -v error -xerror -i <文件> -f null -` 全片解码通过。[文件校验值](../../.work/hit-response-6f1bf2a/checksums.json)

## 推断与边界

旧动作仍随时间向前播放，在短历史移除时会使武器突然换位。固定阶段再退权重消除了这批样本的整数边界跳变。该读数只衡量过渡连续性，不能直接用于评价判定命中误差。前臂距离是骨架近似，已看过贴近胸甲的特写，未进行全模型逐三角形碰撞验证。本轮聚焦步兵，未改马背接战、未跑完整赛事或重采判定表。
