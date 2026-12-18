# 第四阶段 · 五兵种战斗动作复检

## 源码核对

基线 feature/m472-reconstruction / eea1892 和本机已有工作树。sim.js 的 SHA256 为 573D0D3EA1BEA1A316E5EFAE38764B1AD251757702F951C24D0A6DE0DAE4BEAD。上一版 company.js 将骑枪攻击统一映射为 RideLance，导致冲锋时也播放送臂。此次沿用 cavalry.js、sim.js 原有放枪和冲锋判定，company.js 按 aligned 放平，按 charge 抑制主动刺击。握点跟随鞍座，命中后短暂后让。其余招式按单位及事件时刻确定，格挡取 motion.js 最强格挡的时刻。动作变化不增加攻击次数、伤害或防御判定。

Blender 动作曲线见 strikes.py 和 company.py。刀盾有斜劈、横扫、反撩和正挡、高挡、侧拨。长枪有直刺、高位下刺和低位挑刺。步弓与骑弓分别调整拉弦肘和锚点。步弓大剑有过顶劈、横斩、上撩，双手相隔 0.166 米。两类骑兵换剑盾后共用劈斩、横斩和低位反斩，选取节奏不同。

共享 art.js 起始 blob 961c113，已在本工作树接入，增量保存在 combat-entry.patch。异地复现需要 README.md 所列的前置资产和 entry.patch 对应入口，之后再应用 combat-entry.patch。勿在已接入的工作树重复应用。

## 既有实测

README.md 中之前的验收针对上一批资产。对比片使用本轮动工前本地保存的 art.js、company.js、motion.js、company.glb，和新版本使用同一个模拟、场景、时间及镜头。

## 本轮新实测

Windows、Node 26.14.0、Blender 5.3、Edge / ANGLE D3D11 / RTX 3060 Laptop。根目录下执行，报告与录像会覆盖对应生成物。

- Blender 后台执行 human-motion/v4/reference.py 后运行 node human-motion/v4/reference.mjs。parity.json 记录 38 个片段、71 骨、18886 组矩阵，最大元素误差 0.00000185。
- node human-motion/v4/combat-check.mjs 生成 combat.json。种子 17 的 22 段中，已测武器握点偏差最大 0.053 毫米。39 号第 256–271 步枪尖下倾 3.29°–4.23°，握点相对马鞍前后变化小于 0.001 毫米。271 步 charge-mount，枪尖到 94 号中心水平距离 0.214 米。42 号第 280–287 步主动刺击行程 0.435 米。
- node 依次执行 human-motion/v4/audit.mjs、human-motion/v4/crowd.mjs、pose-tests.js、ride-tests.js、mount-tests.js 均通过。群体检查覆盖最多 100 人暂停及回跳。
- 将上述四份旧文件放在 .work/combat/，依次运行 node human-motion/v4/capture.mjs --combat --before --film、node human-motion/v4/capture.mjs --combat --film 和 node human-motion/v4/combat-film.mjs。exchanges.mjs 给出全部镜头。输出 .work/combat/lances.mp4、compare.mp4、normal.mp4。冲锋镜头保留目标，其他镜头单独显示动作主体。每模拟步取 4 帧，以 20 fps 慢放。

## 推断与边界

握点轨迹和画面支持高速夹枪与低速刺击已分离。枪尖水平距离不能证明三维网格精确接触。坡度、遮挡及多人交错可能引发穿插，未穷举所有地图位置和目标高度。正常速度视频由采样帧合成，不能用作实时帧率测试。
