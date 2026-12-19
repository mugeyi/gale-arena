# 刀盾兵真人动捕试绑

后续人体动作优先从真人表演重定向。Blender 局部关键帧负责装备、接触、修形和衔接。素材缺失时保留已有动作，等取得相符的表演后逐项替换。马背、双手持杆和步射需要各自的源表演和装备约束。

## 源码核对

起点为 feature/m472-reconstruction / 1d8bb59 和本机工作树。沿用上一阶段已接入的 art.js 和 world.js、美术资产及 human-motion/v4/company.blend。原始 38 个动作、模型、蒙皮和挂点保留。company.js 只从 sword.glb 取动作，运行时继续克隆原 company.glb 的骨架和网格。默认仅步行刀盾兵使用 CMUWalk、CMURun 和 CMUCut，最后一个接替横扫 CrossCut。斜劈、反撩、格挡保持原版。网址查询串加 ?legacyMotion 可切回原动作。两侧使用相同的镜头修正。共享 world.js 只提交跟拍改动，复现本机全部画面仍需上一阶段工作树的配套资源。

输入为 dongbu/CMU-Soldier-Mocap.zip，SHA256 87D0D3FD7643DA3C62E1974A6100A2AF7C77A0ECA2693D2BD1590DC89681240D。source.py 在 Blender 内直接解析 BVH 层级、时间和 ZYX 通道，逐文件核验清单散列。无需解压或执行包内代码。第 1 行仅校准。按左右腿段比例折算为米，映射源 Z、X、Y 到士兵前、左、上，在第 1 帧相对旋转基础上按目标骨静止矩阵换轴。

| 源骨 | 目标及修正 |
|---|---|
| Hips、LowerBack、Spine、Spine1 | Pelvis、Lumbar、Spine、Thorax。扣除循环的水平行进与漂移，保留骨盆偏移和旋转 |
| Neck、Neck1、Head | Neck、Atlas、Head，补偿参考姿势抬头角 |
| Shoulder、Arm、ForeArm、Hand | Scapula、Clavicle 分摊肩带，利用肘腕相对坐标和目标臂长重解 Upper、Forearm。持盾和握刀方向单独修正 |
| UpLeg、Leg、Foot、ToeBase | Thigh、Calf 按目标腿长与源膝方向求解，Ankle、Foot、Toe 保留滚动。落脚前预调骨盆高度 |

走路 02_01 取 104 至下一周期 236，跑步 02_03 取 29 至 120。原始周期分别约 1.10 和 0.758 秒，测得行程 1.295 和 1.962 米。两者统一到 1.53 米游戏周期并对齐右脚接触，相位取自实际累计行程，保证变速时不会换脚。循环终点作为插值边界，不多停一帧。右手挥击 02_08 取 155–319，第 233 帧刀刃向前。使用游戏原有 6 步前摇和 10 步恢复，压缩了源动作时长。刀刃和盾面没有原始动捕轨道。预览道具仅在 Blender 内显示。

## 批处理与复测

在项目根目录使用 Node，BLENDER 环境变量可指定 Blender 路径。以下命令会重写本目录对应报告。加 --bake 会重新生成 sword.blend、sword.glb 和根目录 mocap-timing.js，手工编辑前另存。加 --film 需要 Edge、Playwright、FFmpeg 及微软雅黑字体。

~~~powershell
node human-motion/mocap/batch.mjs
node human-motion/mocap/batch.mjs --bake --film
~~~

clips.json 每行定义一条表演，帧号从 1 开始。替换同类型数据时先检查前进方向和支撑相位，再更新 start、end、right、stance 或 heading、contact。bake.py 中手部目标及刀路关键帧针对当前右手刀左手盾。不同武器应重新标定刀柄、盾面或双手约束，再在 company.js 的 plan 中限定适用兵种和事件。增加新片段时同步扩充 reference.mjs 的片段数量检查、audit.mjs 的接触样本及 shots.mjs 的镜头组。source.py 的调试入口可打印选段关节坐标。

## 既有实测与本轮新实测

上一阶段的实测仅用于确认基线。本轮在 Windows、Blender 5.3、Node 26.14、Edge WebGL 中运行 bake.py、batch.mjs、capture.mjs、camera.mjs、film.mjs。pose-tests.js、ride-tests.js、mount-tests.js 均通过。sim.js SHA256 573D0D3EA1BEA1A316E5EFAE38764B1AD251757702F951C24D0A6DE0DAE4BEAD。

- parity.json 重新打开保存的 Blender 工程，用 Three.js 逐帧对照 390 帧 × 71 骨，最大矩阵元素误差约 0.0000011。audit.json 另查时长、循环首尾、握点、足底及刀盾间隙。crowd.json 为 8 个时刻的暂停和回跳检查，最多 100 人。
- 以 1.35 和 2.12 米每秒在真实游戏渲染器内作受控直行，固定侧面、固定斜前及平移近景各超过三周期。120 Hz 检查支撑中段的同一鞋跟或前掌，最大水平偏移约 6.0 和 7.3 毫米。测点最低在地面上方约 3 毫米。
- 挥击和追拍使用种子 17 的 0 号士兵真实战局，隐藏其他角色。第 236 步命中时刀轴与朝向点积 0.990。初版随动阶段刀身采样点进入盾面近似体，收盾与调整刀路后同样本无交叠。
- camera.json 逐帧核对两侧人物坐标、相机、目标点、采样时间。固定镜头位移为零。追拍已对朝向插值并缓冲目标，在同一段转身中每 1/80 秒的相邻位移量最大变化由 0.02346 米降到 0.01087 米。beforeDamping 来自加入朝向插值后、调整阻尼前的首次录制。
- .work/mocap/normal.mp4 为 40 fps，compare.mp4 与 detail.mp4 为 20 fps 四分之一速。原始采样 80 Hz，两侧逐帧配对，无光流补帧。

## 推断与边界

接触检查采用鞋底两点、刀身采样线及盾面近似体，未证明所有网格在混战、坡地和极限转向都没有穿插。离线采样不测显示器实时掉帧。Blender 保存时用户目录缩略图写入受限，工程已成功重开并核验。

The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.
