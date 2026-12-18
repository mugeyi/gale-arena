# 动作专项第三阶段 · 基础运动与骑乘

## 源码核对

从 feature/m472-reconstruction 的 e5a2a1c 和同一工作树已接入的美术资产开始。共享文件 art.js 原始 blob 前缀 c10a064，已含第二阶段 horse-motion/entry.patch 对应的战马入口。本轮 art.js 的增量单独保存在 movement-entry.patch。当前工作树已应用。其他工作树须先具备同一批美术资产和战马入口，用 git apply --check human-motion/movement-entry.patch 检查基线。仅检出本提交缺少共享入口和未入库的美术资产。

stepView 和 recording 经 horse-clock.js 在固定步采样，检查点复制只读的足迹状态。locomotion.js 按位移和转角推进步相，footwork.js 解算髋、膝、踝与鞋底。近敌间距评分从 6.5 降至 4.5 时逐渐交还原有战斗步法。骑手读取 horse-runtime.js 中实际播放的动作权重和时间，髋与靴在同一鞍座空间求解。沿用已验收的五种马匹动画和现有人物渲染管线。没有更改判定、模拟状态或录像格式。

## 本轮新实测

Node v26.14.0，Edge / RTX 3060 Laptop GPU，Blender 5.3.0。sim.js SHA256 为 573D0D3EA1BEA1A316E5EFAE38764B1AD251757702F951C24D0A6DE0DAE4BEAD。

- node human-motion/stride-check.mjs 在种子 17 的九段游戏动作中按 120 Hz 采了 1470 个时刻。每段回跳一次，左右大腿、靴与鞋矩阵最大元素差为 0。另测 12 秒连续变速，五种步态都达到过单独播放，鞍座空间计算后骑手髋部最大相邻位移约 0.0103 米。仅该变速项使用合成速度。
- node pose-tests.js、node ride-tests.js、node mount-tests.js 通过。早期版本破坏贴近目标时的减速支撑，已恢复四组原测试，无修改期望值。
- node human-motion/movement.mjs --before --film 和 node human-motion/movement.mjs --film 使用同一战局、相机与时间，隐藏其他单位近摄。前者要求 .work/motion3/ 已有本轮起始 art.js、footwork.js、horse-clock.js。node human-motion/movement-film.mjs 输出 compare.mp4 和 normal.mp4。FFmpeg 完整解码通过。
- node human-motion/sample.mjs --march 后用 Blender 后台运行 human-motion/bind.py -- march。输出位于 .work/motion3/，march.blend 和 march.glb 是刀盾兵行进的 145 帧离线转录，供逐帧调整。游戏实时使用程序步法。

## 既有实测与推断边界

第二阶段马匹按用户已验收状态沿用。上述脚底滑动只统计相邻两帧都平踩的样本，未覆盖滚趾及全部碰撞。鞋网格最低点相对地形约 -9.3 毫米。变速弓兵样本的膝部相邻最大位移约 11.5 厘米，急变速处仍可能显急。脚镫与鞋矩阵原点重合只能证明连接跟随。没有据此判定所有装备都无穿插，也未验证整场性能。战斗重制与倒地、落马、起身等融合继续按第四、第五阶段安排。
