# 将弈 · 欧洲战场装备 V4

## 直剑修订与动作交接

同一基线上，刀盾兵和主帅改用双刃直剑，步兵配直鞘。Blender 5.3 重新生成 arming、command、armingCase 两档，另 28 个运行时网格与换剑前逐字节一致。剑体沿模型 +Y，握点到尖端约 0.9453 米。art.js 在组装时绕握点将整剑和法线转到原有轴线，gear01、gear51 的尖端仍为 (0.152, 0.933, 0)，中点为 (0.076, 0.4665, 0)。pose-contact.js、pose-audit.js 和 combat-lab/actors.js 按直线取点。无需再旋转一次。手腕、动画剪辑与战斗规则未改。双刃仍有刃面与剑身侧面之分。

本轮用 Node 逐项运行 weapons-check.mjs、pose-tests.js、ride-tests.js、mount-tests.js 均通过，见 .work/seated-*.txt。Edge 1920 × 1200 完整队列截图在 .work/pass-1797669359497，移开邻兵的展示镜头在 .work/pass-1797669433274。未重测性能。以下为换剑前的 V4 初版记录。

起点为 feature/m472-reconstruction 的 6f1bf2a35adb6b0f2d1f80cbca80493234eeac12，加上本地环境、人马、甲胄及动作改动。V3 对照使用本轮开工前的 art.js、vesture.js、bow-mesh.js 快照。未暂存、提交或推送。

## 造型与源码核对

延续约 1470 年代欧洲的方向。单刃刀参考大都会博物馆[约 1490 年威尼斯弯刀](https://www.metmuseum.org/art/collection/search/24904)，彩绘木盾的材料参考[15 世纪奥地利大盾](https://www.metmuseum.org/art/collection/search/34130)。圆盾外形沿用游戏接触范围，折带与十字纹为原创阵营识别图案。年代有跨度，骑弓和佩具也按动作空间做了取舍。

- Blender 5.3 在项目根目录执行 `blender --background --factory-startup --python-exit-code 1 --python build-weapons.py` 会重写 weapons.blend、weapons.glb 和 weapons-data.js。源文件含 Near、Field 两套集合，GLB 展示近景，运行时从数据模块读入握点局部坐标，每米 10000 单位。
- art.js、vesture.js 和 bow-mesh.js 分派刀剑、枪矛、盾、弓、箭、箭袋、腰包、佩鞘和挂件。weapons.js 复用网格实例，金属反光用天空与地面颜色近似。贴身小件按角色和距离取舍。未修改战斗规则、动作剪辑、骨架或地形。
- 动作交接以米为单位。步盾和骑盾半径 0.435、0.287。弯刀尖 (0.152, 0.933, 0)，步兵长枪尖和骑枪尖沿局部 Y 到 2.361 和 2.811，副手沿用 offhandSocket。步弓和骑弓末端分别为 (-0.168, ±0.76, 0)、(-0.135, ±0.616, 0)。弓把固定，弓臂弯曲时同步校正法线。箭尖到尾槽约 0.689。

## 本轮新实测

Node v26.14.0，Edge 159.0.4402.55，ANGLE D3D11，RTX 3060 Laptop，1920 × 1200，长风隘种子 17。用 `node .work/weapons-check.mjs --old --headed --gpu` 及去掉 --old 各跑一次。两次战报 SHA-256 均为 `08a6df11bd7c07da791757af75a207c76cb20d044c0b81fdb92376493d1343e9`，与直接模拟一致。sim.js SHA-256 为 `573d0d3ea1bea1a316e5efae38764b1ad251757702f951c24d0a6de0dae4bead`。

| 步数区间 | V3 平均 FPS / P95 毫秒 | V4 平均 FPS / P95 毫秒 |
| --- | --- | --- |
| 220–285 百人 | 63.12 / 20.1 | 62.89 / 19.8 |
| 220–519 交战 | 63.63 / 19.3 | 64.98 / 18.7 |

第 220 步三角形由 4,420,402 增至 4,658,424，绘制调用由 330 到 329。交战段 V4 有 201 / 975 帧超过 16.67 毫秒。两组原始记录和截图在本地 .work/pass-1797668203153、.work/pass-1797668511561，分别见 run.json。对照页 .work/weapons-v4.html 已在 Edge 逐组解码 18 对图。视频 .work/weapons-v4.mp4 为逐帧采集的同机位对照，不用于测帧。

逐项用 node 运行 weapons-check.mjs、bow-tests.js、pose-tests.js、human-motion/arsenal/check.mjs、human-motion/riders/check.mjs、armour-check.mjs、warhorse-check.mjs、ride-tests.js、mount-tests.js 均通过。专项覆盖 34 个网格、盾半径、尖端、枪身握位、92 组弓形变和箭尾位置。日志在 .work/v4-*.txt。

## 既有实测与推断边界

未沿用旧报告的性能结论。单轮对照表明当前分辨率下平均帧率接近，无法证明提速或锁定 60 帧。未跑完整 npm 测试、原生 1600p 或长时间热稳定性测试。密集阵列和贴身转向时长鞘可能与邻兵重叠，未逐帧验证全部接触。
