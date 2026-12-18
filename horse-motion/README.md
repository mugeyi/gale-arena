# 战马动作第二阶段

在 feature/m472-reconstruction 的 0a3c546 和本地战马 V2 工作树上制作。直接打开 warhorse-run.blend 播放 Warhorse.run，或加载 run.glb。两者均为原地动作，前进由外部按 6.35 m/s 补偿。没有替换游戏资产或修改战斗逻辑。

## 近景对照

在相同灯光和机位下用 Three.js 播放三份 Blender 导出。comparison.mp4 以 120 Hz 采样、30 fps 播放。

- 0 至 9.67 秒为侧视和斜前视。左侧按 rig.js、stride.js 采样旧躯干与两段腿链，在 V2 分件上复现。右侧同时更改绑定、腿部静置长度和步态。相同时间并不代表相同落蹄相位。
- 9.67 至 14.5 秒固定旧姿态矩阵，右侧转移新权重，便于观察肩胸连接。两侧都用兼容骨架装载旧位姿，新增关节没有独立发力。旧版为重建对照，马具按预览适配，非战局录像。
- 14.5 秒起显示新动作和骨架。左后、右后、左前、右前依次落地。每周期 0.6 秒、3.81 米，共两个周期。前肢分开控制肘和腕，后肢分开控制膝和飞节，球节承重时下沉。颈部和尾部分段跟随。解析求解后烘焙为逐帧关键帧。

## 复现

从项目根目录运行。需要本地 V2 源文件及对应运行时代码，其中部分尚未纳入基线提交。输入指纹见 evidence.json。使用 Blender 5.3、Node 26.14、项目依赖、Edge 159、FFmpeg 和微软雅黑。命令会重写 .work/horse-r2 中的同名中间文件和视频。

```powershell
node horse-motion/sample.mjs
foreach ($mode in 'old','transfer','run') {
  & 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b --factory-startup --disable-autoexec --python-exit-code 1 --python horse-motion/bind.py -- $mode
  if ($LASTEXITCODE) { throw $mode }
}
node horse-motion/check.mjs
node horse-motion/preview.mjs --film
node horse-motion/film.mjs
node warhorse-check.mjs
```

check.mjs 在导出的 GLB 上检查权重、回放、蹄底和支撑期位移。run 的 145 个采样点中，四蹄均高于 5 毫米的有 24 个。支撑期蹄骨原点最大漂移约 0.002 毫米，蹄底距地约 2 毫米。gap 为同侧前后蹄骨原点距离，不能证明网格无碰撞。loop 比较第 0、72、144 帧的骨骼矩阵，仅新版设计为该周期。error 只对旧轨迹检查前进和高度坐标。warhorse-check.mjs 仅检查原游戏马具接口。

样例只覆盖平地、直线、无骑手、单一速度与领腿。未验证骑手、变速转向、坡地、战斗融合和群体性能。
