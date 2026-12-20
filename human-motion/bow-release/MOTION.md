# 弓箭离弦复核

[新旧慢放](../../.work/bow-release-6f1bf2a/bow-release.mp4) · [步弓](../../.work/bow-release-6f1bf2a/foot.mp4) · [骑射](../../.work/bow-release-6f1bf2a/ride.mp4) · [松指时的坐标和读数](../../.work/bow-release-6f1bf2a/releases.csv) · [逐帧记录](../../.work/bow-release-6f1bf2a/tracks.json)

## 源码核对

起点为 `feature/m472-reconstruction` 的 `6f1bf2a35adb6b0f2d1f80cbca80493234eeac12`，已有未提交的动作与资源改动。对照采用前一轮剑盾完成后的工作区快照，逐文件核验。正式显示指纹 `56ca20e223c7 → e6508c6ff1ec`，I 组实验包 `0d9d629d6d20 → 0fb5a93b3bfd`。两侧内核均为 `b0b01af5ae19`，动作 GLB 均为 `3734901dd6d9`。[完整清单](../../.work/bow-release-6f1bf2a/source.json) · [观察脚本指纹](../../.work/bow-release-6f1bf2a/review.json)。本轮未提交、未推送。

- [company.js](../../company.js) 的步弓层使用连续步速。满弓和回收阶段，双手以同一瞄准方向解算。按 689 mm 的箭和箭台位置取 610 mm 拉距，拉弦手沿面颊退回，弓臂吸收部分横移。骑射由腰部维持平衡，持弓肘向下外侧避开箭路。
- [view-motion.js](../../view-motion.js) 的 `saddleAim` 在抽箭后才转到背向时也保持已选肩侧，避免跨过 ±π 突然翻身。保留定步历史重建。
- [art.js](../../art.js) 在本单位有对应发箭记录、主握弓且未换装时调用 [bow-release.js](../../bow-release.js)。松指前由真实弦中点和箭台定姿。松指后，箭尾和弦共用前送点，箭轴绕箭台转入飞行方向。经过 0.64–0.84 步，箭离开回弹的弦，按受限的三次 Hermite 曲线接入原有弹道。背盾随骑手转动。未改模拟发箭、取消、命中、伤害、判定表或模型。
- [取点脚本](points.mjs) 从弓实例的两端查找实际绘制的两段弦，分开读取箭实例的尾端和尖端。射手相对偏航以马身为零，转身连续展开。世界坐标为米，Y 朝上。弓把为左手挂点，箭尾距箭尖沿箭本地 −X 方向 0.689 m。旧长枪、剑盾的暂存脚本补入此次运行依赖，未改历史报告或期望值。

## 既有实测

[第八轮交接](../../combat-lab/converge/MOTION.md)及[原始样本](../../.experiments/closing-motion-1797681984761/poses.json)给出 I 组 16 次松指当步的箭尖差均值 76.9 mm、最大 263.2 mm。该读数比较箭尖和实验场 `arrowAt`。箭尾与弦的间距需要另量。本轮重跑上版并逐条比对，16 条基线均复现。

## 本轮新实测

在 Windows、Node v26.14.0、Three.js 0.187.0 下运行 [check.mjs](check.mjs)。40 组新旧对照包括 I 组原始 16、补充 9、换边 5 和正式规则 10。每组核对发箭记录与事件序列、弓弦、持箭与飞箭数量、箭长、朝向、向前运动和回放重定位。另对新旧各复核 3 例取消或禁射。[专项日志](../../.work/bow-release-6f1bf2a/checks.log)

每步 50 ms，W 为模拟松指时刻。下表以 W+0.48 步即 24 ms 为片中定格点，间距为箭尾到两段弦交点的三维距离。后两栏是箭尖到实验参考点的差。单位均为毫米，箭尖差用上版 → 新版。正式游戏没有 I 组参考点。

| 场景 | W / 动作 | 旧间距 | 新间距 | W 箭尖差 | 首步箭尖差峰值 |
| --- | --- | ---: | ---: | ---: | ---: |
| 跑停 bowMove | 26 / 18 | 119.6 | <0.1 | 150.7 → 2.4 | 181.1 → 49.1 |
| 跑停 bowMove2 | 26 / 19 | 133.4 | <0.1 | 153.1 → 3.2 | 182.0 → 59.8 |
| 左射 rideLeft | 13 / 25 | 38.1 | <0.1 | 2.2 → 9.9 | 67.7 → 95.4 |
| 右射 rideRight，1 号 | 13 / 26 | 222.9 | <0.1 | 339.2 → 250.5 | 348.5 → 266.0 |
| 移动绕射 kite | 13 / 25 | 35.8 | <0.1 | 46.2 → 34.6 | 66.0 → 104.2 |
| 正式后射 rideRear | 13 / 25 | 428.9 | <0.1 | — | — |

- 松指瞬间上版箭尾也贴弦。跑停两式在 W−0.00001 步到 W 的箭轴跳变为 11.06°、11.34°，W 到 W+0.00001 步的箭尖位移为 142.9、155.7 mm。新版这两处分别小于 0.01° 和 0.01 mm。40 组新版从 W−4 到 W+0.64 的取样中，箭尾与弦的间距均小于 0.1 mm。随后首次分离超过 0.1 mm 的取样在 32.8–42.2 ms。分离后的距离随飞行增大。
- 原 16 例 W 箭尖差均值 76.9 → 5.1 mm，最大 263.2 → 34.6 mm。每例从 W 开始按 1/32 步均匀取 32 点，排除 W+1，合计 512 点均差 63.1 → 36.2 mm。W+1 新版误差均低于 0.1 mm。右射补充样本不计入原 16 例。
- 步弓两式跑到 2.6 m/s，第 16 步已停，第 26 步松指，第 27 步重新迈步。左右侧射松指时均为 4.9 m/s 跑步步态 Canter，偏航 +89.29°、−89.29°。绕射首箭呈现速度 1.99 m/s，常步与快步混合，偏航 +96.74°。正式后射呈现速度 3.87 m/s，快步与跑步混合，偏航 −183.10°。逐帧文件记录速度、步态权重和相位。
- 正式后射在 W−1 至 W+0.64 用盾本地 X=0.05 m、半径 0.29 m 的圆盘近似检测箭杆，交叉由 21/29 降到 0/29。相同输入在 I 组第 13 步由后射角度限制撤射。另有 drawHit 第 13 步中断、abort 第 11 步取消，都未生成飞箭。pinch 第 15 步只生成一支。
- 影片用无头 Edge 159.0.4402.55、RTX 3060 Laptop GPU 渲染，左旧右新，主片 1220 帧，1920 × 1080，30 fps。前七镜使用 I 组同一私有落点高度适配，后射使用正式规则。三段 H.264 均经 ffprobe 核对、ffmpeg 完整解码。[镜头时间和事件](../../.work/bow-release-6f1bf2a/film.json) · [抽帧](../../.work/bow-release-6f1bf2a/review.jpg) · [文件指纹](../../.work/bow-release-6f1bf2a/checksums.json)

下列专项已执行。原始目录使用 `BOW_OUTPUT=bow-release-6f1bf2a`，复跑需新目录。

```powershell
$env:BOW_OUTPUT = "bow-release-$([DateTime]::UtcNow.Ticks)"
node human-motion/bow-release/check.mjs
node human-motion/bow-release/capture.mjs film
node human-motion/bow-release/report.mjs
```

另以 node 直接运行并通过 [bow-tests.js](../../.work/bow-release-6f1bf2a/bow-tests.js.log)、[pose-tests.js](../../.work/bow-release-6f1bf2a/pose-tests.js.log)、[weapons-check.mjs](../../.work/bow-release-6f1bf2a/weapons-check.mjs.log)、[human-motion/riders/check.mjs](../../.work/bow-release-6f1bf2a/human-motion-riders-check.mjs.log)、[human-motion/arsenal/check.mjs](../../.work/bow-release-6f1bf2a/human-motion-arsenal-check.mjs.log)、[剑盾检查](../../.work/bow-release-6f1bf2a/human-motion-sword-shield-check.mjs.log)、[接盾长枪检查](../../.work/bow-release-6f1bf2a/human-motion-short-grip-shield-check.mjs.log)和[长枪检查](../../.work/bow-release-6f1bf2a/human-motion-short-grip-check.mjs.log)。

**未通过的既有检查**　分别在隔离目录运行原版 `node bow-look.js` 和本轮 `node ../../bow-look.js`。同一脚本 48 局、561329 个单位步，转身峰值均为 10.0172°，第 186 行要求低于 9°。两侧均在该断言停止。后面的样本数和最大偏差也不满足原门槛。旧、新均实测 5379 次存活射手放箭，要求多于 6000 次，最大偏航差 120.32082° → 22.97489°，要求低于 3°。脚本用 mesh-probe 的简化角色，不能替代上面的完整骨骼取样。保留原断言和旧验收文件。[上版日志](../../.work/bow-release-6f1bf2a/old-bow-look.log) · [新版日志](../../.work/bow-release-6f1bf2a/bow-look-new.log)

## 推断与边界

[参考点选择](../../combat-lab/converge/paths.js)按动作编号、速度和偏航插值。冻结 I 表的负侧参考为 −0.1344 rad、0.8 m/s，实际右射为 −1.5583 rad、4.9 m/s。参考点不覆盖这个姿态，可能是剩余差异的原因之一。左射当步及绕射的首步峰值也存在回退。未重采判定表，未按实验坐标强拉手臂。箭弦贴合仅代表采样点的几何关系，不保证所有动作、盔甲、弓身和装备逐三角形无穿插。未运行完整验收、联赛或性能压测。
