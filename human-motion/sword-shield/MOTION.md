# 步兵直剑与盾牌

[八段同步慢放 · 33 秒](../../.work/sword-shield-6f1bf2a/sword-shield.mp4) · [直剑 · 16.9 秒](../../.work/sword-shield-6f1bf2a/cuts.mp4) · [盾牌 · 12.1 秒](../../.work/sword-shield-6f1bf2a/shield.mp4) · [分镜与输入](../../.work/sword-shield-6f1bf2a/film.json)

左侧为[上轮短握完成时](../short-grip/SHIELD.md)的剑盾动作，右侧为本轮。机位和时钟同步。金色、青色短线分别标正刃和反刃方向，线长为便于观察而放大。单兵特写在求解整场姿态后才隐藏旁人。视频以 30 fps 播放，速度 0.13 至 0.29 倍。

| 主片时间 | 观察内容 |
| --- | --- |
| 0.0 s | 正面交锋，双方全身 |
| 4.0 / 8.8 s | [01 正刃下劈](../../.work/sword-shield-6f1bf2a/down.jpg)与[03 反刃上挑](../../.work/sword-shield-6f1bf2a/up.jpg)，看锁向到收招 |
| 13.5 / 16.8 s | 04 直刺回收、05 斜向横切 |
| 20.9 / 23.5 s | 行进举盾、[接盾卸力](../../.work/sword-shield-6f1bf2a/block.jpg)和回弹 |
| 28.5 s | 06 主动盾击，观察左肘前送与撤回 |

## 源码核对

- 起点为 `feature/m472-reconstruction` 的 `6f1bf2a35adb6b0f2d1f80cbca80493234eeac12`，已有本地未提交改动。本轮未提交、未推送。运行副本相对上版只变化 [art.js](../../art.js)、[company.js](../../company.js) 和 [sword-shield.js](../../sword-shield.js)。[短握取样入口](../short-grip/stage.mjs)同步收录该依赖，复测默认用新目录并保护上版证据。
- 直剑沿握点到 (0.152, 0.933, 0) m 的原轴线，保留[装备修订](../../WEAPONS-V4.md)的模型装配。按不同招式插值握点、剑尖方向、刃面倾角，用前臂方向重建转腕，同时限制步幅。01 的入刃段参考第八轮同一动作的局部轨迹。贴盾时切削沿盾缘退出，直刺沿盾面法线收手。
- 行进时前送盾面，防守时根据可见的起手举盾，出剑时让出右臂的活动空间。接到已有格挡事件后约 1.55 步压回、4.4 步回弹，再回到戒备。06 采用单独的蓄力和前推动作。后排右侧有长枪时，收盾保持在枪道外。未读取未来命中，未改内核、伤害、武器网格、动画 GLB 或离线判定表。
- **选招差异**　[实验规则](../../combat-lab/trial/rules.js)遇到 02 时改选 03。[正式轮换](../../combat-clips.js)的六个步兵槽位仍会选到 02，例如 `ranks` 的 1 号在 W=15。现在动作混合时把这个槽位映射到 03 并换算接触相位。实测该窗口为 `Act_03/upper`。02 只在复制的观测状态中强制检查，未放回实战。

## 既有实测

[第八轮交接](../../combat-lab/converge/MOTION.md)里 I 组五个实战斩击的剑尖差平均 12.1 mm，最大 32.2 mm。上轮正式资源 `531a35da4ee5`，实验副本 `9d242948610f`。本次先逐文件验证副本，再从[原记录](../../.experiments/closing-motion-1797681984761/poses.json)提取小数步，五个旧读数均在 0.22 mm 内复现。

## 本轮新实测

Windows，Node v26.14.0，Three 0.187.0，Edge 159.0.4402.55，RTX 3060 Laptop，FFmpeg 9.1。内核 `b0b01af5ae19`、GLB `3734901dd6d9`、本版正式入口 `56ca20e223c7`、实验副本 `0d9d629d6d20`。已核对[版本清单](../../.work/sword-shield-6f1bf2a/source.json)、[文件指纹](../../.work/sword-shield-6f1bf2a/fingerprints.txt)、[逐帧数据](../../.work/sword-shield-6f1bf2a/tracks.json)与分镜版本。

[专项检查](check.mjs)每步 16 份，I 组 21 个观察窗口两版各 7,157 帧，正式入口另查 5 个窗口共 1,733 帧。I 组两版的报告、事件、历史、判定记录相同。逐窗口另查 5 个跳时点，包括 W−1.1875 和 W−0.4375。数据按世界米记录，Y 向上。`grip`、`tip`、`bevel`、`normal` 为剑握点、尖端、正刃横向参考点、剑身侧面法线，`disc` 含盾心、上向和法线。`disc.local` 为相对角色根节点的盾心坐标。

### 双刃和转腕

[测量方法](metrics.mjs)在 W−3 到 W 取剑身 70% 位置的中心差分速度，去掉沿剑身的分量。横向速度超过 1 m/s 时，取它与正刃的夹角余弦。绝对值越接近 1，越沿刃口切入。方向用带符号均值判断。下表为无盾对照，04 单独按直刺观察。手腕转角为相邻 1/16 步的 HandR 局部旋转差。

| 动作 | 刃向余弦绝对值均值，上版 → 本版 | 本版带符号均值 | W−1.1875 腕转角 | W 后收招腕转角峰值 |
| --- | ---: | ---: | ---: | ---: |
| 01 下劈 | 0.654 → 0.983 | +0.983 | 11.43° → 0.66° | 49.27° → 3.56° |
| 03 上挑 | 0.361 → 0.954 | −0.954 | 9.34° → 2.63° | 58.59° → 3.74° |
| 05 斜切 | 0.746 → 0.980 | +0.980 | 6.07° → 1.43° | 23.13° → 3.58° |

强制观测的 02 仍有急转。W−0.4375 从 26.34° 到 24.63°，收招峰值从 19.13° 到 24.87°。主将使用 `gear51` 和独立的 `RideBack/upper`，本次 1 号主将 W=6 的握点为 (−51.7872, 3.1921, 0.7112) m，剑尖为 (−51.2401, 3.0115, 1.4607) m。两版该窗口取样一致。

### 首触、举盾和回弹

| I 组窗口 | 首次接触步 | 上版剑尖差 mm | 本版剑尖差 mm |
| --- | ---: | ---: | ---: |
| front / 0 | 7.41443 | 32.14 | 14.92 |
| duel / 0 | 7.31178 | 9.51 | 4.63 |
| trading / 0 | 7.30107 | 7.95 | 7.20 |
| trading / 2 | 7.27318 | 4.05 | 9.38 |
| softHit / 0 | 10.35313 | 6.89 | 5.57 |

- 五次画面剑尖至逻辑剑尖的距离均值从 12.11 mm 降至 8.34 mm。蓝方互砍样本增加 5.32 mm。正式入口没有对应的世界接触点，未套用实验数字。
- [盾网格复查](contact.mjs)沿剑身中线及两侧实际刃口折线检测三角面。9 个正面、换边和对斩窗口各取 W−3 至 W+5，共 1,161 个时刻。至少有一条线与盾网格相交的时刻从 180 个降到 0 个。另测五个小数步的新版首次接触，三条线均未检出穿面。
- `walk` 从第 0 到第 8 步，盾心由 0.877 m 升到 1.118 m。正面防守方第 8、9.5625、12 步盾心前伸分别为 0.543、0.494、0.550 m。06 主动盾击对无盾目标从第 6 步 0.498 m 推到第 9 步 0.907 m。
- [长枪复查](../../.work/short-grip-sword-regression-6f1bf2a/shield.json)的 24 次枪尖差与上轮一致，1 m 原样本仍为 3.22 mm。[常规短握检查](../../.work/short-grip-sword-regression-6f1bf2a/tracks.json)通过。错列和加宽阵列取 4 号枪兵 W−4 至 W+10，每步 8 份。`lane` W=72 的前手至枪尖线段与友盾相交从 25 个时刻降至 0 个。W=24 收势时，从枪兵根位置 (x+1.4, 2.25, z+4) 看，`shiftRow` 和 `lane` 分别仍有 10 和 9 个时刻由 1 号盾牌遮挡枪尖，出现在 W+4.75 以后，两者上版均为 0。原判定中的友军阻挡未变。

### 复测入口

在根目录运行，保留上一轮实验副本与第八轮原始输入。先测试再录制，已生成分镜的输出目录受保护。

```powershell
$env:SWORD_OUTPUT = 'sword-shield-' + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$env:GRIP_OUTPUT = 'short-grip-' + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
node human-motion/sword-shield/check.mjs
node human-motion/short-grip/shield-check.mjs
node human-motion/short-grip/check.mjs
node pose-tests.js
node weapons-check.mjs
node armour-check.mjs
node human-motion/arsenal/check.mjs
node human-motion/sword-shield/capture.mjs film
```

以上均已运行通过。[剑盾日志](../../.work/sword-shield-6f1bf2a/checks.log) · [接盾长枪](../../.work/sword-shield-6f1bf2a/pike-shield-check.log) · [长枪回归](../../.work/sword-shield-6f1bf2a/pike-check.log) · [四项已有测试](../../.work/sword-shield-6f1bf2a/regression.log)。三段 H.264 视频均为 1920 × 1080，已用 ffprobe 核对和 ffmpeg 完整解码。[主片抽帧](../../.work/sword-shield-6f1bf2a/review.jpg)。

## 推断与边界

五个首触样本均为 01，且入刃段与判定参考同一套动作。其他招式的刃向和连续性检查不能代替各自的实战命中校准。格挡后刃口会随盾缘滑开，不能将格挡后的横向速度一概视为主动切削。射线检查覆盖取样时刻的三条线，未穷尽整个刃面、甲片和所有阵列。未运行完整验收、性能压测、联赛或重采判定表。
