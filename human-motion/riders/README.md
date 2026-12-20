# 骑兵动作与署名

riders.glb 中的六段动作改编自 [0 A.D.](https://github.com/0ad/0ad/tree/master/binaries/data/mods/public/art/animation/biped/rider/cavalry)，原作 Wildfire Games and contributors。保留[原项目许可及署名](https://github.com/0ad/0ad/blob/master/LICENSE.txt)。这些改编动画以 [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) 提供。发行时随动画保留来源、署名、改编说明和许可链接。游戏代码、原有模型与动画素材分别管理。

| 游戏动作 | 原作相对路径 | 本地 DAE |
|---|---|---|
| CavalryLance | spearman/gallop_ready.dae | spear_gallop.dae |
| CavalryPoint | spearman/attack_melee_01.dae | attack_melee_01.dae |
| CavalryCut | generic/attack_melee_shield_01.dae | attack_melee_shield_01.dae |
| CavalryShoot | archer/attack_ranged_back.dae | attack_ranged_back.dae |
| CavalryBow | archer/gallop_ready.dae | bow_gallop.dae |
| CavalryFall | generic/death_01.dae | death_01.dae |

用 Blender 5.3 将已烘焙的矩阵转换至 Company 骨架，修正关节轴、座高、枪尖俯角、持弓和剑刃姿势。输出只含骨架及动画，不含网格。游戏通过 company.js 使用马匹步态相位、武器切换、攻击事件和地形约束。骑手与坐骑分离当刻阵亡时，沿游戏落马轨迹混合至 Death。幸存落马走原起身流程。旧版与 CMU 对照入口保持独立。

## 复现

根目录 dongbu 下放置 manifest.json 中的六个原始文件。运行以下命令会重新生成本目录的 riders.glb、manifest.json 和 .work/riders/riders.blend。

~~~powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b --factory-startup --disable-autoexec --python-exit-code 1 --python human-motion/riders/bake.py
node human-motion/riders/check.mjs
node human-motion/mixamo/routes.mjs
~~~
