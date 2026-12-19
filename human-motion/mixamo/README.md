# 五兵种 Mixamo 动作

## 游戏版

弓兵持弓奔跑使用已选定的 C 方案。MixBowRun 和刀盾兵 MixRun 共用 Sword And Shield Run 源数据，分别烘焙。弓兵单独校正躯干、左臂和握弓角度。两者右脚接地相位均为 33/42。持弓行走、换大剑后的跑步和骑射各自使用原有动作。

本轮基于 3f97ff2 及现场工作树。游戏使用现场 art.js 中的 prepareCompany 和 company.pose 渲染入口。该入口和相关场景改动在本轮开始前已存在于未提交文件，单独检出本次提交缺少这部分前置条件。默认加载 human-motion/mixamo/company.glb。网址参数 ?cmuMotion 选择旧动捕，?legacyMotion 保留更早的基础动作。重启已运行的 Node 服务使 server.js 的资源白名单生效。

用 Blender 5.3 运行下列命令。源文件名见 bake.py 的 inputs，来源为 Mixamo。原来的五段沿用试片输入，新增使用 X Bot、60 fps、FBX Binary、无蒙皮和无抽帧。Impact (1) 是未格挡受击，Great Sword Slash 及 (1) 依次为下劈、低扫。--game 不读取腾空重斩。生成的本地 Blender 工程在 .work/mix/live/mix.blend，挂件仅为初始剑盾预览，实际各兵种装备由游戏生成。Bayonet Stab 截取从第 15 到 121 帧的突刺，去掉第二段等待。manifest.json 的 frames 为输入帧数。

    blender -b --factory-startup --disable-autoexec --python-exit-code 1 --python human-motion/mixamo/bake.py -- --game
    Copy-Item .work/mix/live/mix.glb human-motion/mixamo/company.glb
    node human-motion/mixamo/routes.mjs
    node human-motion/mocap/audit.mjs --mixamo
    node human-motion/v4/audit.mjs --mixamo
    node human-motion/v4/capture.mjs --mixamo --film --only=walk,run,cutA,cutB,guardA,pikeA,draw,greatA,greatB,mountedA,bow,archA,charge,point,bowRun
    node human-motion/mixamo/film.mjs

--mixamo 将报告和录像帧写入 .work/mix/live，避免改写原验收数据。行走为 1.35 m/s 定速输入，其余镜头用种子 17，隐藏无关角色。录像逐 1/4 模拟步采样，40 fps 对应半速。feet.json 按定速直行的支撑区间测漂移。audit.json 中的 flatDrift 沿用原版 marchAt 的支撑判据，与新步态的落脚区间不同。routes.mjs 构造动作条件检查可达性，不能替代实战验收。

共 18 段。剑盾七段，双手刺击一段，弓和大剑各五段。枪兵保留原持枪走跑和双手约束。弓兵换装按装备进度融合，骑兵仅混合剑盾、骑射上身轨道。骑枪冲撞、低速主动刺击、骑乘下身、死亡和落马沿用原控制。

## 前一轮刀盾兵本地对照

基于 e7fbdf4 及当时工作树的 Three.js 场景，使用 human-motion/v4/company.blend 和游戏刀盾。只做独立动作试片，未改变战斗逻辑、正式资源入口或其他兵种。FBX 取自 Mixamo 的 Default Character，60 fps、FBX Binary、无关键帧精简、不镜像、不勾选 In Place。Walk 带皮，其余只含动画。源文件仅在本机保留。

在仓库根目录用 Blender 5.3 后台运行，默认输入为用户 Downloads。可在 bake.py 参数后加 -- 和输入目录。三个 Slash 同名文件须按 Cross Slash、Downward Slash、Power Slash 顺序命名为无后缀、 (1)、 (2)。另三个文件为 Sword And Shield Walk、Run、Impact，后者选站姿 Blocked Impact。

    blender -b --factory-startup --disable-autoexec --python-exit-code 1 --python human-motion/mixamo/bake.py
    node human-motion/mixamo/check.mjs
    node human-motion/mixamo/render.mjs --film

运行会覆盖 .work/mix 下的同名试片和生成物。manifest.json 记录实际输入指纹、帧数和前向位移。mix.blend 在 Company 骨架的动作编辑器中切换六个 Mix 动作，时间从第 0 帧到对应帧数减一。mix.glb 导出人物和动作，装备由游戏挂点提供。录制需要 Edge、Playwright、FFmpeg 和微软雅黑字体。

comparison.mp4 每帧推进源时间 1/60 秒，30 fps 播放。侧面和斜前方各一次。左侧取现版 sword.glb 的 CMUWalk、CMURun 和 CMUCut，架盾取 company.glb 的 Block。右侧用 Mix 动作。走跑按各自步幅滚动地面网格，首步大致对齐，随后保留各自步频。挥刀以现版命中相位对齐右侧刀尖最前伸帧。格挡以架盾相位对齐受击前段。较短动作首尾停留有提示。镜头相同，直接采样 AnimationMixer，未经过实战中的混合、接触修正及模拟事件调速。

check.mjs 在导出 GLB 上按 60 Hz 取样。head 为刀刃中心线到头骨上方 6.5 厘米参考点的距离，ground 为刀尖高度，reach 为刀尖前伸坐标，sole 为鞋底前后两个采样点的最低高度。单位为米，@ 后为帧号。以上不能代替全网格碰撞测试。
