# 第九轮动作复核 · J

[看 14 段慢放](../../.work/motion-joint-6f1bf2a-r3/joint-motion.mp4) · [六组定格](../../.work/motion-joint-6f1bf2a-r3/preview.jpg) · [101 条明细](../../.work/motion-joint-6f1bf2a-r3/contacts.csv) · [本机观战](http://127.0.0.1:5203/#swordHorse.I.J.0)

视频左边为交接时的 J，右边为更新展示后的 J，双方使用同输入、同机位、同分数步。前 12 段为 0.15 倍速，最后两段为 0.08 倍速，关键帧各停一秒。黄点标画面挂点，青圈标判定挂点。受击收弓一段改用右手握点作参照。观战页沿用原有 I/J 选择器，更新版在右边，勾选「判定线」可独立逐步看。旧 J 对新 J 请用视频。

## 既有实测

起点为 `feature/m472-reconstruction` 上的 `6f1bf2a35adb6b0f2d1f80cbca80493234eeac12`，工作树已有其他更改。以[交接单](../../combat-lab/joint/MOTION.md)的[冻结 J](../../.work/combat-joint-1797700429061/trial.json)和[自然轮换](../../.experiments/joint-lifecycle-1797700749518/cases.json)为准。交接时[首触记录](../../.experiments/joint-witness-1797701224378/witness.json)共 101 条，有效 90 条，正间隙超过 5 / 100 mm 的分别为 40 / 21 条。本轮另跑[旧包对照](../../.experiments/joint-witness-1797703842813/witness.json)，101 行逐项相同。整份文件的 runner 中 summary.mjs 指纹有差异，不能按整个文件哈希比较。

## 源码核对

[stage.mjs](stage.mjs) 校验冻结文件并在独立目录构建展示副本。[movement.js](movement.js) 由副本里的 company.js 在混合和持械求解阶段调用。挂点观测与观战服务也随副本加载。模拟、时间、原始剪辑、判定表、目标体、装备模型、正式游戏入口和旧实验包均未改。未提交或推送。

- 直剑用 fit/shape 的原始刃线和横向参考。落马佩剑、主将、骑剑与大剑按 J 已选动作、角色序号和锁定轴读取 flight/space 路径。接触前不读取未来结果，接触后按实际分数步减速，短时历史保证收招与跳转连续。06 单独跟随盾心和朝向。02 仍排除，第二格仍选 03。未启用 ranger1Horse。
- 双人拒马在站定后按 cover 和前后排预摆，撤势时不再误播起手。落马枪维持原枪长，沿枪轴平移实际枪杆，前手距后手 424 mm，小盾贴在前臂外侧。让行时减掉夹枪权重。骑剑低位外展随刃高变化，颈部动作分配到三节骨骼，缰绳仍接马衔。
- 落马弓骑的近敌样本在原 company.js 中因净空不足退出引导，bow-release.js 又只根据 k 选择骑射拉弓点。J 的 flight/air.js 使用单独的 dismounted 起点。展示副本按该点抬弓并让箭尾回到面颊旁，受击或友军挡线时保留箭并松弦，取消事件不产生飞箭。
- [包指纹](../../.work/motion-joint-6f1bf2a-r3/source.json)记录内核 `b0b01af5ae19…`、游戏 `0a6cc135b456…`、原 J `2a28a91519df…` 和本轮 `ca1655afdbadc5a65ed486f8bc037f7ad7930c474c06e40c1391fa385760c913`。校验覆盖改变的 9 个展示与观测文件，规则沿用原包。

## 本轮新实测

[复查记录](../../.experiments/joint-witness-1797703844926/witness.json)保留全部 101 条。90 条命中、接盾或拒马中，正间隙超过 5 / 100 mm 的分别降至 **10 / 0**，最大正间隙 **433.6 → 11.9 mm**。11 条被阻止或开窗重叠另列。101 条的尖端或盾心差最大 0.4 mm。表中单位为 mm，正间隙表示分离，负值表示重叠。视频以渲染矩阵计算偏差，表格沿用 witness 的坐标量化，末位可能差 0.1 mm。

| 样本 | 分数步 | 尖端或盾心差 原 → 新 | 表面间隙 原 → 新 |
| --- | ---: | ---: | ---: |
| 03 · slot2_0 | 8.3232 | 584.2 → 0.1 | +148.1 → −0.9 |
| 05 · slot4_0 | 7.6026 | 508.0 → 0.1 | +433.6 → 0.0 |
| 04 · slot3_0 | 7.7628 | 571.3 → 0.1 | −152.3 → −0.9 |
| 06 · slot5_0 | 7.7994 | 256.1 → 0.0 | −93.4 → +10.4 |
| swordHorse · 马身 | 6.6338 | 704.5 → 0.0 | +251.8 → 0.0 |
| swordDown · 小盾 | 7.0265 | 176.4 → 0.0 | −70.1 → 0.0 |
| pairWall · 马颈 | 73.0899 | 566.7 → 0.1 | +283.3 → 0.0 |
| footLancer · 落马步刺 | 5.9334 | 591.4 → 0.1 | −95.1 → 0.0 |
| braceCav · 落马步刺 | 172.8063 | 1101.0 → 0.0 | +343.6 → 0.0 |
| changeLance · 开窗重叠，无扣血 | 41.0000 | 1651.9 → 0.1 | +957.7 → −97.3 |
| switchRider · 第二击 | 115.8151 | 407.2 → 0.1 | +391.8 → +0.1 |

- [判定与挂点](../../.work/motion-joint-6f1bf2a-r3/contacts.json)逐条记录判定段、窗口、目标、受击、剪辑权重、原版与新版挂点。guide.raw 为本次引导前的双手，guide.final 为最终挂点。原始选刃依据保留在判定表中。04 在每 1/16 步采样时，旧版首次进入 0.1 mm 内为 6.8878，新版为 7.7628，与判定同一采样点。
- [逐帧检查](../../.work/motion-joint-6f1bf2a-r3/sweeps.json)共 18 段 2,466 帧，回跳首触复算一致。直剑中心与两刃、枪杆中心线合计 1,161 帧未检出与自盾三角面穿越。三段落马枪完整引导的 70 帧中，前手到预期握点的偏差小于 0.005 mm。两次骑剑共 290 帧，剑身中心线未检出穿过本马 Coat 蒙皮。
- [同输入复验](../../.work/motion-joint-6f1bf2a-r3/events.json)共 185 组，包含重复场景和矩阵。判定事件、备注、双方生命、位置历史和结果哈希逐组相同。[矩阵](../../.experiments/joint-matrix-1797703836775/series.json)有 126 个输入、378 次运行。[生命周期](../../.experiments/joint-lifecycle-1797703839212/cases.json)通过 25 项，检查 18 个自然轮换窗口。换装期间没有新出手，分数步回放会提前呈现当前步末已握住的剑，记录中可见拔剑完成前 1/16 步已经持剑，此时没有攻击窗口。
- [动作复验](../../.experiments/joint-motion-1797703847337/poses.json)有 162 组、1,558 帧、118 个可比点，其中 I 的 81 组逐项未变。J 的 17 个离弦点最大差 2.4 mm，12 个冲锋接触最大差 0.3 mm。独立的 closePike 短握首触仍差 3.2 mm。
- [补充输入](../../.work/motion-joint-6f1bf2a-r3/supplement.json)含 28 组正反面输入和 7 组过程检查。主将左、右偏移及延迟出手覆盖三种骑斩和反刃挥空。自马阻挡样本来自枪骑与弓骑佩剑。落马弓骑覆盖跑停、转身、拉弓受击与放箭后受击。近敌在侧的离弦箭尖差由 513.95 mm 降至 0.01 mm 内。拉弓受击后第 12.25 步，箭尾距手由 321.4 mm 降至 0.01 mm 内。挡线收弓未消耗射序，两名让行骑手均退出夹枪。
- [观战页](../../.experiments/joint-web-1797703946216/browser.json)完成 51 项检查，未记录浏览器错误。[视频与数据校验](../../.work/motion-joint-6f1bf2a-r3/verified.json)记录脚本指纹和各段定格秒数，成片为 1920×1080、30 fps、1,641 帧、54.7 秒。FFmpeg 严格解码、定格时间、画内标记和偏差核对通过。

## 推断与边界

1. 余下 10 条超过 5 mm 的正间隙分别来自 06 两条、07 两条、09 两条、switchBow 一条和 switchRider 三条。fit/actions.js 对盾击和枪刺每步取两段，infantry/geometry.js 在分段端点之间做线性扫掠。在同一时刻用原判定武器单独复算，瞬时曲线仍有 5.78–11.89 mm 间隙，分段线性插值的绝对间隙小于 0.01 mm。详见 contacts.json 的 residual。若调整细分会改变判定，需由判定窗口另立候选。
2. 有效记录中最大负间隙为双将第 6 步开窗即重叠的 −129.2 mm。大剑 switchBow 在第 38.2115 步仍出现相邻 1/16 步局部腕角变化 73.9°，快速转腕值得继续复查。未将其消除计入本轮结论。
3. 间隙以胶囊与盾行为准，射线检查覆盖所列中心线或刃线。未验证全部手指、护手厚度、衣甲和全动作库。补测的自马阻挡不能推及主将全部骑斩。未运行全量联赛、外部盲测或正式版验收。

## 复现

在项目根目录用 PowerShell 执行。运行时为 Node v26.14.0、Edge 159.0.4402.55、RTX 3060 Laptop GPU 和 FFmpeg 9.1。以下重跑用新目录保存结果，suite 会创建新的 .experiments 记录。已有本轮包可直接用最后一行启动。

```powershell
$env:JOINT_MOTION_OUTPUT = 'motion-joint-' + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
node human-motion/joint/suite.mjs
node human-motion/joint/check.mjs
node human-motion/joint/supplement.mjs
node human-motion/joint/capture.mjs film
$lab = Join-Path .work "$env:JOINT_MOTION_OUTPUT/lab"
$web = node combat-lab/joint/checks/web.mjs $lab
node human-motion/joint/verify.mjs $web[0]
node combat-lab/joint/viewer.mjs .work/motion-joint-6f1bf2a-r3/lab 5203
```

本轮实际目录为 `.work/motion-joint-6f1bf2a-r3`，对应 web 目录为 `.experiments/joint-web-1797703946216`。[suite.json](../../.work/motion-joint-6f1bf2a-r3/suite.json)记录各专项脚本、参数与产物。动作改编自 0 A.D. / Wildfire Games and contributors，沿用 CC BY-SA 3.0。
