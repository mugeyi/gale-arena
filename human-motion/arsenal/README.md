# 将弈 · 五兵种动作库

本目录的 arsenal.glb 包含 Act_01 至 Act_30，只有骨架、动画，不重复打包游戏网格。源文件来自用户提供的 30 个 DAE，原作 [0 A.D. / Wildfire Games and contributors](https://github.com/0ad/0ad/tree/master/binaries/data/mods/public/art/animation/biped)。保留[项目署名及许可](https://github.com/0ad/0ad/blob/master/LICENSE.txt)。这些改编动画按 [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) 提供，发行时请随动画保留原作者、来源、许可和改编说明。本说明只涉及这批动画。

## 映射与运行

编号对应 manifest.json 中的输入、SHA-256、原始帧率与参考帧。原始文件名为移除两位编号及下划线后的名称。下表中的目录相对于原仓库 binaries/data/mods/public/art/animation/biped。

| 编号 | 来源目录 | 正式播放条件 |
| --- | --- | --- |
| 01–06 | infantry/swordsman | 刀盾攻击，06 按盾击主姿势对齐 |
| 07–09 | infantry/pikeman | 长枪兵常规刺击 |
| 10–13 | formations/anti_cavalry | 已结阵枪兵面对近处骑兵，依据前方友军推断前后排，待机与出刺分开 |
| 14–17 | infantry/swordsman | 步弓换大剑后还击 |
| 18–19 | infantry/archer | 步弓射击，移动时保留步态，站稳后才采用完整射姿 |
| 20–24 | rider/cavalry/spearman | 主动刺击，保留上一批刺击变体，不用于压枪冲撞 |
| 25–26 | rider/cavalry/archer | 骑射，与前一批骑射轮换 |
| 27–28 | rider/cavalry/generic | 两种骑兵拔剑持盾后，与前一批挥砍轮换 |
| 29–30 | rider/cavalry | 布阵时通过“上下马演示”先下后上，开战立即退出。战斗中被迫离鞍继续使用原落马与恢复规则 |

在 Blender 5.3 中按 24 / 30 fps 的输入采样，校正非零起始时间、局部轴、身体比例、骨盆座高、脚底和持械方向，统一烘焙至 120 fps。原作时长保存在 GLB，游戏内按实际攻击准备和恢复阶段重映射。contact 数值是人工或轨迹估算的表现标记，不参与命中和伤害计算。

combat-clips.js 只根据单位、动画结束帧、姿态和步速选择动作。view-motion.js 以短历史重建反骑姿势，company.js 分上下身混合并在渲染时处理抓握、脚和马镫。art.js 计算真实位移速度并提供地形和坐骑信息。上下马演示的时间仅由 main.js 传给视图。没有改动模拟器或回放格式。

## 构建与回归

从项目根目录执行。重建会覆盖本目录的 GLB、清单和 .work/arsenal/arsenal.blend，需有对应的 dongbu 原始输入及 human-motion/v4/company.blend。测试只读取生成资源。

~~~powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b --factory-startup --disable-autoexec --python-exit-code 1 --python human-motion/arsenal/bake.py
node human-motion/arsenal/check.mjs
node human-motion/riders/check.mjs
node human-motion/mixamo/routes.mjs
~~~

