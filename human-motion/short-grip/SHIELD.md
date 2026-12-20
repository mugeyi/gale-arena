# 长枪短握 · 贴身遇盾

[新旧同步慢放，26 秒](../../.work/short-grip-shield-6f1bf2a/shield/short-grip.mp4) · [双腕，4.7 秒](../../.work/short-grip-shield-6f1bf2a/shield/hands.mp4) · [侧面定格](../../.work/short-grip-shield-6f1bf2a/shield/contact.jpg) · [俯视定格](../../.work/short-grip-shield-6f1bf2a/shield/top.jpg) · [分镜](../../.work/short-grip-shield-6f1bf2a/shield/film.json)

左为[上一版短握](MOTION.md)，右为本次调整。两边使用第八轮 I 组 `closePike` 原输入，0 号长枪对 2 号持盾步兵。画面白点标枪尖，黄圈标同一时刻的判定枪尖。第 6 秒和第 13 秒都停在第 8.85296631 步。第 4 段相机跟随各自的双手中点，求解全场姿态后才隐藏其他人。

## 源码核对

起点为 `feature/m472-reconstruction` 的 `6f1bf2a35adb6b0f2d1f80cbca80493234eeac12`，原工作树有未提交改动。本次未提交、未推送。对比上一版实验副本，运行资源只改动三处。

- [pike-grip.js](../../pike-grip.js) 根据正面盾兵、空余枪道和可用移握量混入贴盾姿态。引导曲线取自已验收 07 式的局部枪尖轨迹，按 1.32 m 移握，从 W−3 到 W 每 1/4 步取一点。插值后按实际握位修正，抬枪尾，压低枪尖，从整杆的长度倒推双手。前肘下沉，后肘外展，腕部接近转角上限时缓入。按盾板曲度、盾脐和外沿凸起限制前送及回收。
- [art.js](../../art.js) 把当前对方盾面的变换传给动作层。[company.js](../../company.js) 在落脚前将重心适当移回后腿，下一次混合前还原骨盆。世界根节点沿原模拟路径移动。按盾面约束整杆，再一起解算双臂。
- 未改模拟、伤害、出手时刻、判定表、手套或 GLB。动作层不读取未来命中或实验结果。I 组采用实验提供的移握量，正式回放沿用原有空间估计。

## 既有实测

[第八轮记录](../../combat-lab/converge/MOTION.md)的最终资源为 `8ab7bfdaa03f`，I 组封存包为 `1a37d0d3a5db`。同一接盾样本在最初版本的两枪尖距离为 1,453.8 mm。[上一版数据](../../.work/short-grip-review-6f1bf2a/tracks.json)记录为 581.5 mm。视频左侧采用后者，正式入口资源为 `97688e5b6a7a`，实验副本为 `2cd5682a2a05`。复测先逐文件核对上一版封存副本，再复现小数步、判定枪尖和画面枪尖。

## 本轮新实测

Windows、Node v26.14.0、Three 0.187.0、Edge 159.0.4402.55、RTX 3060 Laptop、FFmpeg 9.1。内核 `b0b01af5ae19`，GLB `3734901dd6d9`，本版正式资源 `531a35da4ee5`，实验副本 `9d242948610f`。已核对[运行资源](../../.work/short-grip-shield-6f1bf2a/source.json)、数据、视频分镜版本及[文件散列](../../.work/short-grip-shield-6f1bf2a/shield/fingerprints.txt)。

### 首次接盾的三维距离

| 从画面枪尖量到 | 1 m 原样本上版 | 1 m 原样本本版 | 24 次上版均值 | 24 次本版均值 |
| --- | ---: | ---: | ---: | ---: |
| 判定枪尖 `path[2]` | 581.5 mm | 3.2 mm | 534.6 mm | 2.1 mm |
| 扫掠接触点 `hit.point` | 565.8 mm | 39.3 mm | 514.8 mm | 36.4 mm |

- [形状定义](../../combat-lab/fit/shape.js)给枪尖段设置了半径。判定枪尖是这段的轴线端点，扫掠接触点记录两个碰撞体相接的位置。原样本的两个判定位置相距 41.1 mm。画面枪尖世界坐标为 (0.369592, 1.268967, 0.039590) m，判定枪尖为 (0.369589, 1.272186, 0.039574) m，Y 轴向上。
- 对画面盾面另做射线检查。从前手沿实际枪轴求与盾网格的首个交点。原样本在判定首次接盾时，上版射线绕开盾面，本版枪尖距该交点尚有 60.2 mm，第 9.125 步缩到 7.6 mm。判定触发后，画面继续前送并随盾回收。
- [接盾专项](shield-check.mjs)改动敌兵起始距离，0.94 至 1.46 m 共 12 档，每档换边一次。22 次 `shield`，1.40 m 两次为[仅接盾免伤](../../combat-lab/fit/actions.js) `bind`。双方报告、历史、事件和判定记录逐项一致。首次接盾两枪尖最大差 7.3 mm。从锁向到接盾前，逐场求均值再平均为 555.9 → 1.6 mm。
- 每步 8 份，共 3,864 个时刻，另测 24 个首次接盾小数步。双腕折角峰值 24.81°，相邻 1/8 步手部转角最大 4.87° 以内。锁向至 W 两手相距 0.424 m，枪长 3.396 m。手套、护腕和前臂蒙皮三角面到枪杆外径的最小余量 1.012 mm。轴线射线击中盾网格的样本里，最小余量 4.99 mm。[逐帧数据](../../.work/short-grip-shield-6f1bf2a/shield.json) · [专项日志](../../.work/short-grip-shield-6f1bf2a/shield.log)
- [常规短握复查](check.mjs)覆盖 I 组 13 个窗口和正式入口 6 个窗口，共 3,395 个近景样本和 441 个远景整步。近景、远景手部最小余量分别为 1.013 和 1.632 mm。原样本最大相邻手部转角从 5.01° 降到 4.62°，正式入口同场从 7.52° 降到 4.71°。其余三个短握接触样本 `short`、`packed`、`shiftRow` 的两枪尖距离仍为 259.7、411.5、322.8 mm。[数据](../../.work/short-grip-shield-6f1bf2a/tracks.json) · [日志](../../.work/short-grip-shield-6f1bf2a/full.log)

### 复测

本轮执行下列入口。重新运行时，在项目根目录指定新的 `GRIP_OUTPUT`，保留这次证据。需保留本机第八轮封存包和上版实验副本。

```powershell
$env:GRIP_OUTPUT = 'short-grip-' + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
node human-motion/short-grip/shield-check.mjs
node human-motion/short-grip/check.mjs
node pose-tests.js
node weapons-check.mjs
node armour-check.mjs
node human-motion/arsenal/check.mjs
node human-motion/short-grip/capture.mjs shield film
```

以上测试均通过。[四项回归日志](../../.work/short-grip-shield-6f1bf2a/regression.log)。主片 779 帧，双腕片 142 帧，均为 1920 × 1080、30 fps、H.264。用 ffprobe 核对，ffmpeg 完整解码并抽帧[复看](../../.work/short-grip-shield-6f1bf2a/shield/review.jpg)。

## 推断与边界

24 次均为同一正面接盾场景的距离和换边变体。动作引导与判定源自同一套 07 式，数据反映两者在这些输入下的一致性。盾面射线只检查沿枪轴的距离，未验证整片刃面和每个采样间隙。正式回放只检查姿态与握位，毫米误差属于 I 组。未运行全量验收、联赛或重新烘焙判定表。
