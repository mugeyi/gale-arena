# 马背接战复核

[新旧慢放](../../.work/lance-contact-6f1bf2a/lance-contact.mp4) · [正面对冲](../../.work/lance-contact-6f1bf2a/opposed.mp4) · [左右穿越](../../.work/lance-contact-6f1bf2a/passing.mp4) · [低速骑枪](../../.work/lance-contact-6f1bf2a/point.mp4) · [24 帧总览](../../.work/lance-contact-6f1bf2a/review.jpg)

左旧右新。每个镜头共用输入、规则、时间和相机。金点跟踪红方画面枪尖，青圈跟踪实验 I 的判定枪尖。只在判定开启至首次接触之间显示青圈和三维距离。特写定格时的白色虚线是对方被扫中的碰撞体投影，读数中的净空针对红方自己的坐骑。片尾单独看握枪侧。

| 全片时间 | 观察位置 |
| --- | --- |
| 0.00 秒 | 正面对冲，比较马鞍起伏时枪托和肘部的位置 |
| 3.63 秒 | 对冲特写，4.83 秒定格于对方马颈判定区 |
| 6.57 秒、11.07 秒 | 两条补充穿越路线，观察交错、转向、重新提枪 |
| 15.30 秒、20.63 秒 | 低速主动刺与局部放大，22.17 秒定格于对方躯干判定区 |
| 24.43 秒 | 短助跑，枪杆先触及对手。圆圈仍然标示判定枪尖 |
| 29.97 秒 | 回看持枪侧，33.60 秒定格于收枪第 50 步。旧版护手包络重叠 49.2 mm，新版留出 55.6 mm |

## 源码核对

以 `feature/m472-reconstruction` 上的 `6f1bf2a35adb6b0f2d1f80cbca80493234eeac12` 和开工时已有改动为起点。对照为[受击过渡上轮封存](../../.work/hit-response-6f1bf2a/source.json)。本轮未提交、未推送，保留原工作树。模拟、判定轨迹、伤害、模型和动作包未改。

- [art.js](../../art.js) 将接敌距离及目标的盾牌状态交给 [company.js](../../company.js)。骑手仍按原来的骑乘层、鞍座和受击时钟取样。持枪期间由 [lance-pose.js](../../lance-pose.js) 解算右臂，再同步实际武器挂点。收枪换装、转交、落马和骑剑保留原有分支。
- [局部关键帧](../../lance-keys.js) 来自 [flight 动作采样](../../combat-lab/flight/bake.mjs) 的 1 条平枪、6 组带盾及无盾目标的主动刺，W−3 至 W 每 1/4 步。局部坐标以骑手所在位置的地面为原点，前、上、右为正。夹枪在进入接敌距离时逐渐消除鞍座起伏对枪尖的影响。主动刺按队内序号和动作时刻选式，握点与枪尖一起转腕。锁定后沿已记录的朝向出枪。运行时不读取实验命中记录或未来目标坐标。
- 右手至尖端 2.811 m，枪托在握点后方 1.035 m。以马颈、头颌与衔铁的实时骨骼位置留出枪杆和护手空间。前送时在固定横向间距的平面上按臂长与杆长寻找握点，肘部保留弯曲。转向时手臂够不到的位置允许枪尖外让。
- [隔离封存脚本](stage.mjs) 检查原包、内核及未改文件的指纹，只置换以上四个运行文件。此前短握、直剑与盾牌、离弦、受击四组 `stage.mjs` 同步纳入新增的两个模块，保留各自的预期值和已封存证据。动作改编自 0 A.D. / Wildfire Games and contributors，CC BY-SA 3.0。

## 既有实测

[第八轮交接第 5 项](../../combat-lab/converge/MOTION.md) 在资源 `8ab7bfdaa03f` 上记录了 7 次夹枪接触，平均 44.5 mm，最高 113.9 mm，另有主动刺 198.7 mm。[原始姿态](../../.experiments/closing-motion-1797681984761/poses.json) 使用保留四位小数的画面坐标。将本轮旧版读数按同样方式取整，8 组均复现原坐标与误差。直接读实例矩阵时主动刺为 198.779 mm。初查误将交接中的动作名作为强制动作输入，复制游标导致鞍座相位变化，约 126 mm 的读数已排除。表格和视频均未指定动作片段。

## 本轮新实测

Windows，Node.js v26.14.0，Three.js 0.187.0。正式资源 `cdfdee0d6225 → 65fc64e71c5a`，实验封存 `70bc98df6f45 → a3c0b9dd1711`。两侧内核 `b0b01af5ae19`、人形 GLB `3734901dd6d9`、马匹 GLB `9c7acb4a8e61` 一致。完整指纹见 [source.json](../../.work/lance-contact-6f1bf2a/source.json)。

每步 50 ms。W 为动作的计划末步，T 为首次扫掠的分数步。按[交接脚本](../../combat-lab/converge/checks/motion.mjs)在结算步还原 `weapon(field,u,T,T-tick+1).blade.b`，与同刻武器实例的世界枪尖求三维距离。另存 `event.hit.point` 和命中部位。枪杆先碰到、被拒止和枪尖命中分别记录。表内长度均为 mm。窗口峰值从判定开启算至 T，净空取整个持枪采样段的最小值。

| 输入 | W | T | 旧版尖端差 | 新版尖端差 | 新版窗口峰值 | 新版净空 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| opposed 正面对冲 | 57 | 54.1226 | 113.851 | 0.283 | 0.28 | 69.1 |
| rideThrough 原预设 | 57 | 54.1226 | 113.851 | 0.283 | 0.28 | 69.1 |
| 斜向穿越，锁向 −0.1372 rad | 8 | 6.8670 | 282.169 | 0.129 | 26.12 | 120.0 |
| 反向穿越，锁向 +0.1372 rad | 8 | 5.6183 | 81.645 | 0.232 | 25.64 | 34.2 |
| point 低速主动刺 | 7 | 6.3239 | 198.779 | 0.327 | 0.71 | 31.1 |
| trot 短助跑，枪杆接触 | 45 | 44.4133 | 545.862 | 0.418 | 0.65 | 34.4 |
| rushCav 2 号，枪杆接触 | 36 | 35.5227 | 912.211 | 0.404 | 0.65 | 46.9 |
| lineCav 0 号 | 74 | 73.4044 | 47.875 | 0.339 | 21.87 | 52.1 |
| horseSide | 75 | 73.3761 | 35.436 | 0.281 | 29.26 | 63.4 |
| horseFront | 74 | 71.3342 | 0.206 | 0.224 | 1.79 | 52.7 |
| charge | 74 | 73.3815 | 0.048 | 0.283 | 21.89 | 54.5 |
| checked 被拒止 | 74 | 73.3815 | 0.048 | 0.283 | 21.89 | 77.4 |

原 7 组夹枪均差从 44.474 降至 0.282，最大从 113.851 降至 0.339。原 `rideThrough` 在第一次相撞后顶停，之后换剑。[补充输入](cases.mjs) 保留种子 17，以初距 8 m、双方初速 7.6 m/s、侧向偏置 ±0.05 m 和朝向 ±0.35 rad 跑 42 步，确认第 17 步双方纵向顺序反转。

- [实验回放](check.mjs) 逐组核对完整事件、实验记录与结果签名。39 组包括原 8 组及换边、双向穿越、另一侧骑手、并排骑兵及 6 个主动刺槽位。11,369 对持枪姿态，每步 16 等分，加取 T 和整数步右侧极限。覆盖 W、T 前后各三步，追踪至 W+12，遇换装或落马提前结束。所有首次接触均差 0.346，最大 1.558，发生在换边的 lineCav。全窗口峰值 29.258，发生在 horseSide 开窗第 72 步。整数步两侧枪尖位移最大 1.821。
- [马颈测量](neck.mjs) 对自身坐骑实时蒙皮后的 8,329 个相关三角形，按枪轴截取区间并测量投影距离。杆、护手、枪刃的保守包络半径分别为 36、120、49。旧版 10 组出现包络重叠，新版最小净空 27.906，位置为 rushCav 1 号。对冲两例再查 1,106 帧换装和骑剑过程，包含鞍侧收存的骑枪，最低 75.057，止于落马之前。
- 新旧鞍座和骨盆世界位置逐样本一致。握点与武器实例原点最大差小于 0.001。相邻采样的右腕局部转角上限由 36.7° 降到 28.5°，两条穿越分别从 19.2°、18.9° 降到 2.9°、7.1°。原地低速刺的局部峰值则从 15.8° 升至 16.7°。短促前送仍然较快。
- [正式规则复跑](game.mjs) 39 组、5,634 对姿态，新旧事件序列与战斗日志一致，坐骑上持枪最小净空 27.906。正式规则的对冲在第 56 步出现 `charge-block`，实验 I 在第 54.1226 步扫到马颈。正式内核未提供相同的枪尖坐标，上表的逻辑尖端差仅适用于实验 I。
- [慢放录制](capture.mjs) 使用 Edge 159.0.4402.55、RTX 3060 Laptop GPU、D3D11。[成片检查](verify.mjs) 使用 FFmpeg 9.1 对四个 MP4 全片解码，核对帧数、分辨率与 8 个定格的距离和净空。总片 H.264，1920×1080，30 fps，1,073 帧，35.77 秒。

[接触汇总](../../.work/lance-contact-6f1bf2a/contact.csv) · [W 前后各三步及 T](../../.work/lance-contact-6f1bf2a/phases.csv) · [密集轨迹](../../.work/lance-contact-6f1bf2a/tracks.json) · [正式对照](../../.work/lance-contact-6f1bf2a/game.json) · [逐镜头记录](../../.work/lance-contact-6f1bf2a/film.json) · [校验值](../../.work/lance-contact-6f1bf2a/verified.json)

轨迹中位置为世界坐标米，Y 向上。平枪读数 0–11。步态栏为名称、权重、周期相位，角度栏为当前朝向与锁向差。保留枪托、握点、枪尖、鞍座、马颈、肩肘和手腕。表中 `active=0` 时不计入判定窗口，T 之后即使仍有模板坐标也只是参考。无轴向交集的分区在 JSON 中记为空。

### 本轮命令

在根目录以 PowerShell 执行，输出名为 `lance-contact-6f1bf2a`。下一次复跑应使用新目录。录制前需可用的本机 Edge 和 FFmpeg。

```powershell
$env:LANCE_OUTPUT = "lance-contact-$([DateTime]::UtcNow.Ticks)"
node human-motion/lance-contact/check.mjs
node human-motion/lance-contact/game.mjs
node human-motion/lance-contact/capture.mjs film
node human-motion/lance-contact/verify.mjs
```

以下 10 个 Node 入口均以退出码 0 完成，日志在[本轮目录](../../.work/lance-contact-6f1bf2a/)。四组旧专项各自使用新输出目录。未执行发布构建、正式盲测或模拟平衡调整。

```powershell
node bow-tests.js
node pose-tests.js
node weapons-check.mjs
node human-motion/riders/check.mjs
node human-motion/arsenal/check.mjs
node human-motion/hit-response/check.mjs
node human-motion/bow-release/check.mjs
node human-motion/sword-shield/check.mjs
node human-motion/short-grip/shield-check.mjs
node human-motion/short-grip/check.mjs
```

## 推断与边界

接敌前的枪轴向锁定方向过渡，解释了开窗第一帧的剩余误差。直线对照 charge 和 checked 的首次差由 0.048 上升至 0.283，均仍在 1 mm 内。净空只覆盖所采姿态的己方马颈、鬃毛、头颌与衔铁相关网格。保守包络重叠不等同于可见金属表面的实际穿入深度。对方受击后枪尖可能进入对方模型，片中白线表示实验碰撞体的边界。未对所有马匹转向、落马、步兵拒马的独立动作或人体关节生理极限作保证。
