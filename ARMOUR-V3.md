# 欧洲甲胄 V3

基线 feature/m472-reconstruction 6f1bf2a 和本地人物、马匹、长风隘、动作窗口成果。原 HORSE-MOTION-HANDOFF.md 记录 V2 当时的接点。当前主战场用 company.js 的全身骨架及动作库，旧式局部骨架仍供部分分离姿势和 Node 检查使用。仅检出 HEAD 不含全部资产。

## 美术和接口

Blender 5.3 的 build-armour.py 生成 armour.blend、静态部件陈列 armour.glb 和游戏用 armour-data.js。工作区已有同名手工调整时先备份。重新生成可在项目根目录运行以下命令。

```powershell
& 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe' --background --factory-startup --python-exit-code 1 --python build-armour.py
```

造型以 15 世纪晚期西欧为方向，原创建模。参考[大都会博物馆约 1470 至 1480 年米兰盔](https://www.metmuseum.org/art/collection/search/25391)的开放面部轮廓。[皇家军械博物馆布面甲 III.1450](https://royalarmouries.org/collection/object/object-40524)属于 16 世纪中叶，只参考布面与铆钉结构。游戏内各兵种搭配、阵营颜色、金属反光与锁甲纹理均为美术设计。没有复制馆藏网格，未对整套装备逐件断代。

- armour.js 按骨名绑定到 human-motion/v4/company.glb，沿用现有 Uniform 和 sallet1 的同一静姿。近景全身甲占用原头饰的绘制位置。远景按空间网格简化制服，合并至一个网格，保留每个代表顶点的原始骨权重。制服与甲片共用动作采样，不改变出手与接触判定。
- Upper、Clavicle 负责肩甲，Forearm、Upper 负责肘，Hand 负责手背，Thigh、Calf 负责腿部。导入后左右骨名无点号。若替换绑定文件，请校验两件网格绑定矩阵一致、角色身高、肩宽和腕位。主要挂载位置来自 build-armour.py 和 armour.js。
- art.js 的旧人物路径只接入头盔、躯干、领口及腰甲。部分离鞍状态可能少显示四肢甲片。金属使用实时材质和近似天空反射，锁甲环用表面纹理表现。肩部仍可能随极端姿态挤压，远景细节会简化。

## 本轮验证

node armour-check.mjs 覆盖两队六套装束、三角索引、权重和两档往返切换。node human-motion/arsenal/check.mjs、node human-motion/riders/check.mjs、node warhorse-check.mjs 均通过。未跑全套 npm 测试。没有改模拟、动作片段或战斗判定。

本机 Edge 159、Node v26.14、RTX 3060 Laptop、1920×1200 精细档，种子 17。通过 node .work/armour-check.mjs --old --headed --gpu 与移除 --old 的同脚本运行。前者只把 art.js 和 company.js 换为 V3 开工时的副本。16 组机位、内核指纹和终局摘要一致。288 和 307 步沿用旧采集脚本的单位迭代过滤，新动作路径也按索引遍历，因此仍有其他人的身体遮挡，这两张只作参考。

|指标|升级前|V3|
|---|---:|---:|
|220 至 285 步满编 FPS|55.44|62.19|
|220 至 519 步交战 FPS|56.86|62.84|
|交战 P95 毫秒|20.6|19.2|
|超过 16.67 毫秒|532/853|281/942|
|第 220 步首帧调用|529|329|
|第 220 步首帧三角面|8,022,816|4,409,192|

[升级前记录](.work/pass-1797667743302/run.json) · [V3 记录](.work/pass-1797667790018/run.json) · [较早的升级前重复测量](.work/pass-1797667349359/run.json) · [同镜头对比](.work/armour-v3.html) · [实机逐帧视频](.work/armour-film-1797667895654/V2-V3.mp4)

较早的升级前交战均值为 64.32 FPS，显卡功耗和调度有波动，帧率差异不宜外推。视频为固定步长逐帧采集，不用于测帧。.work 下证据只保存在本机。
