# 战马连续蒙皮与战局接入

本轮基线为 feature/m472-reconstruction 的 5c10416 和本地人物 V1、战马 V2 工作树。README.md 记录上轮独立样例。新的 Blender 入口为 horse.blend，游戏近景加载 horse.glb，远景使用 field.glb。源战马 warhorse.blend 未覆盖。

本工作树的 art.js 和 view-motion.js 已接入新马。两份文件在接手前已有未提交的美术改动，entry.patch 只保存本轮相对接手现场的变化。不要在已接入的工作树重复应用。仅检出 Git 提交缺少原 V2 现场，不能直接复现本次游戏接入。

## 制作和编辑

- build.py 读取战马 V2，surface.py 将胸廓、颈根、臀部与四肢做成一张闭合连通网格。上段采用体素融合和减面，前臂及胫骨下方沿切口续接关节环。头部细节、角质蹄壳、鬃尾及鞍具保留独立表面。肩胛带沿胸廓移动，后髋跟随骨盆。关节角度为针对该模型的动画限制。
- Blender 中选择 JiangYi.Warhorse，在 Action Editor 切换 Idle、Walk、Trot、Canter、Gallop。每段 0 至 60 帧，末帧用于闭环。导出时间统一到一秒，游戏按每步 1.48、2.19、3.07、3.81 米和实际行程采样。站立呼吸周期 3.6 秒。冲锋使用最快的 Gallop 和原骑手战斗姿势，无跳跃。
- 编辑时打开视图叠加和 IK • targets and poles 骨骼集合。默认播放 FK 烘焙。切换腕部 Carpus 或飞节 Hock 上的 FK → IK 约束影响至 1，调节 IK_ 和 Pole_ 控制骨。控制的是球节目标和弯曲平面。控制器不进入 GLB。手工修改需重新烘焙并导出，重跑 build.py 会从 V2 重建并覆盖本目录的源文件和两份 GLB。
- 游戏通过 art.js 调用 horse-runtime.js。单马使用独立骨架和混合器，同档同色复用几何，多个配色共享索引和位置。移除预览缰绳与马镫后合批，缰绳取口环骨骼和手位，镫取实际靴位，骑手取鞍座相对绑定姿态的变换。horse-clock.js 用 WeakMap 保存固定步长相位，由 view-motion.js 和 replay.js 保存、回读检查点，不在战报中增加字段。dismount-motion.js 提供离鞍后的移动距离。服务器只额外开放两份 GLB 与加载器依赖。
- 参考 [肯塔基大学马骨架图](https://afs.mgcafe.uky.edu/files/equine_skeletal_structure.pdf)、[肌肉与骨架图解](https://www.healinganimals.org/wp-content/uploads/2021/05/Equine-Anatomy-PhysiologyEvolution.pdf)、[蒙大拿州立大学步态说明](https://animalrangeextension.montana.edu/equine/locomotion.html) 和用户提供的 horse-gait-final.mp4 平地跑段。动作是人工曲线和解析求解，没有复制跳跃片段。

## 复验

在项目根目录执行。需要本地 V2 美术文件、项目依赖、Blender 5.3、Node 26、Edge、FFmpeg 和微软雅黑。详见 audit.json 的输入指纹。前两条生成独立对照，已有 .work/horse-r2/old.glb 时可省略。所有录屏与中间值位于 .work/horse-v3。

```powershell
node horse-motion/sample.mjs
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b --factory-startup --disable-autoexec --python-exit-code 1 --python horse-motion/bind.py -- old
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b --factory-startup --disable-autoexec --python-exit-code 1 --python horse-motion/build.py
node horse-motion/verify.mjs
node horse-motion/studio.mjs --film
node horse-motion/battle.mjs --film --legacy
node horse-motion/battle.mjs --film
node horse-motion/battle.mjs --bench
node horse-motion/battle.mjs --home
node horse-motion/reel.mjs
```

## 验收口径

- riders.mp4 为种子 17、枪骑兵 36、同一摄影机和时间的游戏渲染。近景隐藏其余单位。battle.mp4 包含两种单骑及未隐藏队友的战局。side.mp4 使用 V2 两段腿链复现与新版疾驰。study.mp4 每段四秒展示一个完整周期。gaits.mp4 按代表速度循环。
- 每段检查 61 个采样点和 60 帧左右侧深度遮挡。visibility 为 160 像素每米时，按主权重归类的各段最小可见像素数。它能发现整段消失，不能证明每个角度都完全无穿插。parity 比较每五帧的 Blender 求值网格与 GLB 近景皮肤抽样顶点，单位米。drift 为平地支撑时补回行程的蹄骨原点漂移。runtime.floorError 是模拟变速时蹄骨低于目标的距离。均不等于山坡上的实际蹄底误差。
- 100 骑为合成渲染压力场景，960 × 640，8 帧预热，30 帧含同步读回。性能随硬件及后台负载变化。未穷尽极端坡度、急转、落马和所有装备组合。旧 warhorse-check.mjs 在 Node 默认验证旧接口，新马由 verify.mjs 和浏览器战场检查。
