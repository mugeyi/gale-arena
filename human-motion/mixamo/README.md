# 刀盾兵 Mixamo 本地对照

基于 e7fbdf4 及当时工作树的 Three.js 场景，使用 human-motion/v4/company.blend 和游戏刀盾。只做独立动作试片，未改变战斗逻辑、正式资源入口或其他兵种。FBX 取自 Mixamo 的 Default Character，60 fps、FBX Binary、无关键帧精简、不镜像、不勾选 In Place。Walk 带皮，其余只含动画。源文件仅在本机保留。

在仓库根目录用 Blender 5.3 后台运行，默认输入为用户 Downloads。可在 bake.py 参数后加 -- 和输入目录。三个 Slash 同名文件须按 Cross Slash、Downward Slash、Power Slash 顺序命名为无后缀、 (1)、 (2)。另三个文件为 Sword And Shield Walk、Run、Impact，后者选站姿 Blocked Impact。

    blender -b --factory-startup --disable-autoexec --python-exit-code 1 --python human-motion/mixamo/bake.py
    node human-motion/mixamo/check.mjs
    node human-motion/mixamo/render.mjs --film

运行会覆盖 .work/mix 下的同名试片和生成物。manifest.json 记录实际输入指纹、帧数和前向位移。mix.blend 在 Company 骨架的动作编辑器中切换六个 Mix 动作，时间从第 0 帧到对应帧数减一。mix.glb 导出人物和动作，装备由游戏挂点提供。录制需要 Edge、Playwright、FFmpeg 和微软雅黑字体。

comparison.mp4 每帧推进源时间 1/60 秒，30 fps 播放。侧面和斜前方各一次。左侧取现版 sword.glb 的 CMUWalk、CMURun 和 CMUCut，架盾取 company.glb 的 Block。右侧用 Mix 动作。走跑按各自步幅滚动地面网格，首步大致对齐，随后保留各自步频。挥刀以现版命中相位对齐右侧刀尖最前伸帧。格挡以架盾相位对齐受击前段。较短动作首尾停留有提示。镜头相同，直接采样 AnimationMixer，未经过实战中的混合、接触修正及模拟事件调速。

check.mjs 在导出 GLB 上按 60 Hz 取样。head 为刀刃中心线到头骨上方 6.5 厘米参考点的距离，ground 为刀尖高度，reach 为刀尖前伸坐标，sole 为鞋底前后两个采样点的最低高度。单位为米，@ 后为帧号。以上不能代替全网格碰撞测试。
