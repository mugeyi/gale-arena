# 《将弈》人物 V1、战马 V2 → 动作窗口

动作窗口可直接从当前工作树开始。先按 [AGENTS.md](AGENTS.md) 核对分支和改动。交接时为 feature/m472-reconstruction，HEAD 17c168b，人物、战马、环境及部分动作都还在本地。单独检出 HEAD 会丢失这些模型。本文记录美术接口，项目排期以 ROADMAP.md 为准。

## 能改到什么程度

现有角色适合做步态、重心、持握、挥砍和骑乘的第一轮细化。肩胛、前臂旋转、手指开合、马匹多关节屈伸都可重新设计。以下数字是当前参考姿势，允许随新绑定调整。建议先拿刀盾兵 0 和枪骑兵 36 做样本，保留旧模型入口作同镜头对照，再扩展到五兵种。不要把静态 GLB 当成带有完整解剖骨架的动画文件。

- 画面窗口负责 build-soldier.py、build-warhorse.py、两套 .blend、.glb、*-data.js、soldier.js、warhorse.js 的形体、材质和装备。动作窗口可以在副本或独立构建脚本里重绑、拆分网格、加权，完成后同步新接点。重新运行建模脚本会覆盖对应的三个输出文件，先保护手工编辑。
- 动作窗口可继续改 build-motion.py、motion.js、motion-data.js、motion.glb、body-ik.js、contact-pose.js、bow-pose.js、riding-pose.js、stride.js、footwork.js、dismount-motion.js、view-motion.js。保留已有动作改动。动作阶段可接管 rig.js 和 art.js 的骨架、关节矩阵及姿势接入，画面窗口暂缓同步编辑这两处。新增动作建议放独立模块。
- 视觉调整保持模拟步长、出手时点、射击与伤害、换装、落马状态、命令和回放协议不变。动画按模拟 tick 和小数采样，避免依赖上一显示帧的积分。正放、暂停、倒拖和切画质要能复现相同姿势。

## 坐标及数据流

单位米、弧度。游戏局部 +X 前，+Y 上，+Z 角色右，side 为左 −1、右 +1。Blender 建模点为 (x,−z,y)。art.js 的 local(x,y,z,a,rx,ry) 构造 Euler(rx,ry,a,'YZX')，参数 a 绕 Z 轴。返回值复用临时矩阵，跨调用保存前 clone。装备插槽 r 的存放顺序为 [rz,rx,ry]。

运行时按 [art.js](art.js) 的 soldiers → detailRig/drawHorse 和 [rig.js](rig.js) 的 rigPool 工作。近景为精细档、视锥内且距离小于 13 米，离场淡出另有限制。身体近景用 SkinnedMesh，远景用实例。四肢另用按关节排列的实例。模型来自 Blender 同源打包数据，人物每米 20000 单位，马每米 10000 单位。soldier.js 的 appendMesh 按键缓存，标签 1 金属、2 阵营色、3 人脸、4 马毛、5 鬃尾及深色毛。新增体型需同步缓存键和预热路径。不要修改生成数据来调动作。

### 人体

|部位|当前参考与接入点|
|---|---|
|骨盆|base 叠加 pelvis，步行中心高度 0.884，骑乘 1.642，另有 bob、sink、受击和离鞍偏移。seat 为 pelvis × frame，弓骑转体后 root 与 seat 分开|
|躯干与头|rig.js 的 base → chest(0,0.04,0) → head(0,0.49,0)，均为父空间。第 4 骨用于背后附件。肩胛和脊柱细分可重新蒙皮|
|肩与手|肩起点默认 (0,0.412,±0.245)，优先使用 acting.left/right.start。手腕取对应 .p 与 .r，经 hands 矩阵转换，近战常用 pelvis，射箭等使用 root。肘见 solveElbow、armJoint。arm0/arm1 沿局部 +Y 缩放到关节长度|
|髋与脚|左右髋沿 seat 的 Z 偏移 ±0.121，膝沿大腿 −Y 0.424，踝沿小腿 −Y 0.366。步行经过 plantFeet，鞋底约 −0.082。骑乘屈腿见 art.js 的 inSeat 分支|
|手套|近景 fingers-1、fingers1 为固定握姿，远景 hand 简化。需要手指张合时拆出掌指和拇指，以握柄为接触目标。保留或适配 mesh-probe.js 所读的实例顺序和名称|

### 马体、鞍具与人马接触

|部位|当前参考与接入点|
|---|---|
|马身|马体矩阵为 base × 沿 Y 平移 0.034 × bob。近景骨序 base、chest、head、tail。颈根 chest 相对 base 为 (0.51,1.39,0)，头相对 chest 为 (0.48,0.72,0)，尾根相对 base 为 (−0.9,1.45,0)|
|腿与蹄|前后 end 为 +1、−1，腿根 (0.59 × end, 1.31 + 0.034 × bob, 0.201 × side)。stride.js 的 mountedPhase、hoofPath、solveLeg 负责支撑和摆动。两段目标长度 0.626、0.613，模型静长 0.612、0.56。蹄原点离地 0.135。实例为 hthighK、hindK、shinK、hoof，K 是兵种号|
|下一步步态|目前只有两段腿链。建议分别对前腿腕、后腿飞节、球节和蹄建立控制，支撑期先锁蹄底，再反求关节。保留 foldHoof、坡地和落马接管。重设腿长时同步校准静长缩放|
|鞍座|鞍面约 (−0.024,1.645,0)，弓骑上身旋转不应带动整套鞍具。鞍桥、鞍垫、胸带、后鞧、笼头在马体网格内。鬃毛随颈、尾毛随尾根，尚无逐束动力学|
|马镫|近景每侧 stirrup 使用 grounded.shoe 的完整矩阵。踏板中心在鞋局部 (0.097,−0.089,0)，镫带下端 (0.097,0.09,0)，上端在马体局部 (−0.105,1.55,±0.295)。当前由脚驱动，未做受力约束。若改为脚跟镫，先确定镫长，再解髋膝踝，避免双向依赖|
|缰绳|马口环静位 (1.353,1.798,±0.135)，近景 warhorse.js 的 bitPosition 使用头颈旋转。换骨轴或添加平移时同步改为新骨矩阵和逆绑定矩阵。经两段导向点到左手 .p + (−0.015,−0.037,0)，无有效手位则回落到鞍前。弓骑双手射击时可细化松缰|
|分离|dismount-motion.js 的 departure 控人，releasedHorse 控马。离鞍后用独立 base，近景空镫挂马侧，缰绳回鞍前。淡出和远景省略动态镫带与缰绳。不得继续引用原骑手鞋或手矩阵|

### 武器插槽

- [riding-pose.js](riding-pose.js) 的 saddleRest 为 (−0.216,0.117,0.458)，r 为 (0.83,0.046,0.057)。beltRest 为 (−0.124,0.048,0.493)，r 为 (2.09,0,0)。落马时 poleRest 向步行位混合。
- [bow-pose.js](bow-pose.js) 的骑弓收纳位 (−0.156,0.067,−0.492)，步弓肩位 (−0.317,0.322,−0.153)，步弓手刀鞘 (0.068,0.052,0.304)，背盾 (−0.333,0.304,−0.098)。第二握点默认沿握柄 Y 偏移 −0.166。实际父矩阵看 art.js 的 place、hands、seat 和 restSlot。
- 使用 acting.primaryGrip、swordPose、shieldGrip、passing 和换装状态决定所有权。动作重做后检查武器在手、鞍、背和地面之间连续移动，特别留意骑射转身、持盾兼控缰、落马及恢复。

## 快速验证

在项目根目录运行下列只读专项。新测试读取实际网格矩阵。若重设计解算方式，应保留接触、分离和回放检查，可调整采样入口。

```powershell
node warhorse-check.mjs
node pose-tests.js
node ride-tests.js
node mount-tests.js
```

种子 17，0、60、85、145、220 步看 36 枪骑、43 弓骑、49 主帅。第 86 号骑手的马在第 279 步倒下，288 和 307 看分离与起身。warhorse-check.mjs 抽查 34 组左右接点，校验衔环与头骨变换、镫带端点、鞋镫关系和低档切换。它不能证明没有其他穿模或滑步。局部隔离只改绘制迭代器，保留原单位索引及整场模拟。

本机对照在 [.work/warhorse-v2.html](.work/warhorse-v2.html)，[V1](.work/pass-1797615422792/run.json) 与 [V2](.work/pass-1797615557621/run.json) 含机位、代码指纹、运行时和终局摘要。.work 为本机忽略目录。画面基准为 1920×1200 精细档，另留意 2560×1600 的慢帧。后续把动作改变和镜头、分辨率、画质改变分开测量。
