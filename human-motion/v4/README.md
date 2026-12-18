# 统一士兵 · 第四阶段

## 源码核对

起点为 feature/m472-reconstruction 的 18576cb 和本机工作树。原 soldier.blend 提供制服、面部、手、鞋与头盔。soldier.glb 是静态部件，motion.glb 有四骨与一个 Animation，human-motion/cut.glb 是 62 骨的独立刀盾兵片段。原 art.js 逐段摆放胳膊、腿、手和武器，rig.js 只驱动局部躯干。换掉离线片段无法让这一渲染路径自动更新。

本次从 V1 重新绑定，保留头部与制服造型。新袖管和裤腿有连续关节环。两侧肩胛、锁骨和腰椎分配躯干扭转，手套、硬头盔和脚掌单独分区。所有动作先由 Blender 内的曲线、解析双连杆 IK 和局部变换求解，再按 30 Hz 存为 0–30 帧 Action。控制器用于后续编辑，GLB 只含变形骨架、挂点与动画。默认打开 Thrust 第 17 帧，Preview weapons 集合显示长枪。切换动画时按需要切换武器与 hood1、sallet1 的显示。Controls 默认隐藏，IK 影响为 0。先将 IK 和 Pole 对齐当前姿势再提高影响，避免切换跳变。双手控制器同属 Shaft，脚踝目标由 Roll 控制。控制器的初始位置对应长枪突刺，无逐帧自动匹配 FK 的工具。

游戏通过 server.js 放行指定 GLB，company.js 使用 GLTFLoader、SkeletonUtils.clone、SkinnedMesh 和 AnimationMixer。各人有独立骨架，复用几何、材质和片段。按模拟时间绝对采样两个分层，腿部用第三阶段的世界落脚点和鞍座目标修正。武器复用原有游戏实例，实际挂在手骨的子节点，枪杆握点相距 0.424 米。盾面避让后重解手臂。弓臂按拉距分档弯曲，弓弦、搭箭和发射共用握点。命中由原 endTick 与 pre 驱动，刀盾 0.375、枪和骑刀 0.56、放箭 0.66 为归一化接触时刻。飞行、判伤和回放协议未修改。

当前工作树已经接入。art.js 是共享文件，起始 blob 1ee6cf5。本提交通过 entry.patch 单独记录这一段差异，未收录其他窗口的未提交资产。另一工作树须先具备 V1 人体、战马和第三阶段入口，再用 git apply --check human-motion/v4/entry.patch 确认基线。仅检出这个提交不能恢复本机的全部美术工程。

## 编辑与复测

从仓库根目录运行。构建会覆盖本目录的 company.blend 和 company.glb，手工修改过的源文件应先另存。

```powershell
node human-motion/v4/props.mjs
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b --factory-startup --disable-autoexec --python-exit-code 1 --python human-motion/bind.py -- company
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b --factory-startup --disable-autoexec --python-exit-code 1 --python human-motion/v4/reference.py
node human-motion/v4/reference.mjs
node human-motion/v4/audit.mjs
node human-motion/v4/crowd.mjs
node human-motion/v4/stress.mjs
node human-motion/v4/capture.mjs --before --film
node human-motion/v4/capture.mjs --all --film
node human-motion/v4/capture.mjs --field
node human-motion/v4/film.mjs
```

旧版录制依赖 .work/human4/art.js 的起始快照。成片、截图及临时数据放在 .work/human4。field 模式输出 40 Hz 的 field-%03d.jpg。其余采样使用 80 Hz，20 fps 编码为四分之一速。单人取景先计算原战局距离，再隐藏其他单位和无关箭矢。群战镜头保留所有单位。

## 证据与边界

- 既有实测沿用第二阶段战马与第三阶段步法的已交付资产，既有录像不作为本轮视觉结论。
- 本轮新实测使用 Windows、Node v26.14.0、Blender 5.3.0、Edge、RTX 3060 Laptop GPU 和种子 17。audit.json 保存基线文件指纹、12 段实测、握点、骨长、鞋底、事件和回跳差异。flatDrift 只统计行走与跑动中相邻两个平踩采样的踝位移。未采集某类指标时不读其初始化值。
- parity.json 比较重新打开的 .blend 与 GLTFLoader 输出，每个动作 7 个时刻、71 根骨骼，比较蒙皮矩阵。crowd.json 记录完整战局 8 个时刻的暂停重绘与逆序回跳。Node 旧姿势测试保留原兼容入口，新路径由 v4 脚本注入真实 GLB 单独验收。
- 推断边界包括极端拥挤的多人持械穿插、全部地形和不同显卡的帧率。受击及格挡用事件包络混合动作关键姿势。落马到起身的特殊过渡仍沿用原路径。预览武器是刚性参考，弓臂和弦的实时变化在游戏端完成。近身碰撞解算以视觉避让为目标，不能保证所有顶点零交叠。
- 运动参考包括 [Muybridge 连续摄影馆藏索引](https://www.loc.gov/item/92502809/)、[World Archery 教练手册](https://extranet.worldarchery.sport/documents/index.php/Coaches/Accreditation/Coaching_Levels/Coaching_Manual_Level2.pdf#page=198)与 [Fiore 长枪防守资料](https://www.wiktenauer.com/wiki/Fiore)。未导入第三方动画。
