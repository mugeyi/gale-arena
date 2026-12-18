# 人体动作第一阶段 · 刀盾兵

直接打开 infantry.blend，播放 Infantry.cut。时间线为 0–144 帧，120 fps，1.2 秒。第 30 帧蓄力，第 43 帧送髋，第 54 帧为出刀观察点，第 69 帧制动，第 109 帧回收。cut.glb 是同一次导出的独立预览。无须启动游戏。正式比赛未切换骨架。

## 结构和范围

骨架含 62 根骨骼，包含根节点和两个握点。脊柱分为腰段、背段与胸廓，颈部与头部分离。两侧肩胛、锁骨、上臂、前臂及辅助扭转骨传递运动。手套沿用 V1 闭握造型，分指做小幅屈伸。刀盾刚性跟随握点。脚掌以左前掌为支点，右脚踏出再收回。源网格在绑定副本中保留分件，尚无开放手型和可交互的 IK 控制面板。脚本在烘焙前求解双臂和双腿，输出逐帧本地骨骼关键帧。

Blender 使用 +X 前、+Y 左、+Z 上。V1 武器、盾牌来自运行时精细网格。只绑定近景刀盾兵的默认头型和盔帽。未覆盖其他兵种、体型、坐骑、碰撞、实战融合及满编性能。

## 复现与证据

基线为 17c168b 加交接工作树。独立模型可直接使用。重复采样需要当时根目录的 soldier.blend、soldier-data.js、warhorse.js 等未提交美术文件。输入哈希及本轮结果见 evidence.json。在项目根目录执行以下命令会重写 .work/human-r1 内的同名临时文件，不会覆盖本目录的模型。

```powershell
node human-motion/sample.mjs
foreach ($m in 'cut','old','transfer') {
  & 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b --factory-startup --disable-autoexec --python-exit-code 1 --python human-motion/bind.py -- $m
}
node human-motion/check.mjs
node human-motion/preview.mjs --film
node human-motion/film.mjs
```

- sample.mjs 调用现有动作演示的第二次交锋，种子 53，第 75 步，保留对手对挥刀的影响。记录红方 0 号骨矩阵、分件矩阵和武器几何。
- old 把旧躯干权重和独立肢体变换复现在统一的导出骨架上，便于共用原网格、材质、灯光和视角。头盔和头部采用刚性近似，忽略场地和角色整体平移。transfer 复用同一组矩阵，改用新权重和分段脊柱。两者的双手相对原采样最大误差均小于 0.001 毫米。
- cut 是独立的踏步斜劈空挥。片中前两段同时改变绑定和动作，第三段才是同动作对照，第四段用主要骨骼的连线展示新动作。每段取 145 帧并以 30 fps 播放。新旧动作的 54 帧仅作对齐参考。不能用空挥推断实战能否接触盾面。
- check.mjs 对导出物检查权重、握点、左前掌支点、姿态跳转和关节旋转。preview.mjs 通过本地 Edge 读取 GLB，在相同布光下渲染，按帧测量鞋底最低点。仅在 cut 测支点漂移，仅在 old 和 transfer 测旧握点误差。未测分支的零值无实测含义。footMin 和 peak 是每帧两鞋所有顶点最低值的全段最小和最大值，单位米。
- film.mjs 使用 Windows 微软雅黑和 FFmpeg 合成 comparison.mp4、slash.mp4 和 comparison.jpg。录像在本机 .work/human-r1，不随提交分发。
