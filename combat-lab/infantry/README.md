# 将弈　第三轮近战判定对照

[打开实验场](http://127.0.0.1:5190/) · [实测结论](ROUND-3.md) · [直剑与动作交接](CONTACT.md) · [对照约定](protocol.md)

本目录在第二轮实验场旁独立工作。只由原版 step 推进状态。绿色虚线是 B 简化动作，橙线是 C 标准离线轨迹，白线按本场实际持械姿态另行抽样。没有新的扣血、开局选项或正式战报字段。兵种沿用项目名称「刀盾兵」，画面和取样均使用双刃直剑。

![三种判定和本场姿态](../../.experiments/infantry-web-1797670629044/sword.png)

## 看哪几处

| 打开后选择出手或点击结果 | 观察重点 |
|---|---|
| [枪杆穿友军](http://127.0.0.1:5190/#shaft.0.window) 和 [移开前排](http://127.0.0.1:5190/#clear.0.window) | 两边旧伤害都是 11。前者两种方案都挡住。后者能看出杆压盾与枪尖触身的分歧。 |
| [互击第二轮挥剑](http://127.0.0.1:5190/#trading.2.window) | 勾选刃向，点「情境复测」。正刃斜下斩接触盾牌。 |
| [直剑第二式](http://127.0.0.1:5190/#variants.1.window) | 比较 B、C 和实景接触时刻。剑尖与剑身方向各有意义。 |
| [盾击夹侧](http://127.0.0.1:5190/#both.5.early) 和 [留出空间](http://127.0.0.1:5190/#room.5.early) | 点提前观察下的结果。06 的盾缘可能先碰友军。 |
| [离开刀距](http://127.0.0.1:5190/#retreat.0.early) | 窗口过早时，C 会额外给出一次对撤离者的接触。 |
| [枪前横穿](http://127.0.0.1:5190/#edgeC.0.locked) | 切换前后一步与锁定方向，看提前两步固定攻击轴的代价。 |
| [骑乘主将](http://127.0.0.1:5190/#mounted.0.window) 和 [失马起身](http://127.0.0.1:5190/#dismounted.0.window) | 拖动到俯视看横向错位。只列 A 和本场姿态。 |

W 是旧结算步，毫秒均相对它计算。每步 50 毫秒。点击判定卡会跳到首次观测点，开窗时已有重叠会标注星号或文字。左右键按 1/16 步，Shift 加左右键按整步，空格播放。允许拖动、滚轮缩放和 0.1、0.25、0.5、1 倍速。窗口覆盖 W−3 到 W+1，便于对焦动作。实验 JSON 记录输入、时间、原报告散列、四种对照条件和可用的离线复测。

盾面与受击体开关画的是场中人物。B 和 C 在脚下中心上方使用独立简化体。白线为每步 16 份的显示抽样，断开的线段表示整步边界可疑。复测的数值采用每步 64 份。画面中看到白线进入盾牌不能直接证明击伤。跳变、开窗重叠、边界候选、未复测和回抽分开处理。

## 重开本次已测版

在项目根目录用 PowerShell 运行。当前 5190 已启动。需要并存可换空闲端口，例如 5191。命令在前台运行，Ctrl+C 只结束自己这次运行的服务。

```powershell
$lab = '.work/combat-infantry-1797670574428/combat-lab/infantry'
$results = '.experiments/infantry-check-1797670613351'
$poses = '.experiments/infantry-pose-1797670581017'
node "$lab/server.mjs" $results $poses 5191
```

服务只接受 127.0.0.1 和声明端口的 GET、HEAD，启动时验证并固定依赖及数据。服务使用[封存的实验文件清单](../../.work/combat-infantry-1797670574428/lab.json)。第二轮 5188 仍保留旧装备和旧校准画面。

## 重新采样

1. 在项目根目录检查工作树、Node 与共享资源。现有直剑底本已封存，运行 `node combat-lab/infantry/pack.mjs` 即可建立新的独占副本。输出中以 combat-infantry 开头的目录中包含实验源码、正式模拟的只读依赖和模型。默认底本指纹见下方命令。
2. 若在没有这份底本的环境复验，先从相同工作树运行 `node combat-lab/freeze.mjs save 8ab7bfdaa03f12aa63ff6de102605d2aafeed6a60548222f519cb33e16d55ecb`。已有目录会拒绝覆盖。不同工作树要重新取 snapshot().manifest.build，另用新的完整指纹执行 freeze 和 pack 的第一参数。新一轮数据单列，不能替换旧证据。所需未跟踪资产无法单凭 HEAD 还原。
3. 将下面的路径换成 pack 输出的目录，每次运行都会新建实验目录。把 check 和 witness 输出的两个目录分别交给 summary、browser 和 server。解读方式见[结果与限制](ROUND-3.md)。

```powershell
$lab = '.work/combat-infantry-1797670574428/combat-lab/infantry'
node "$lab/check.mjs"
node "$lab/witness.mjs"
node "$lab/transition.mjs"
$results = '.experiments/infantry-check-1797670613351'
$poses = '.experiments/infantry-pose-1797670581017'
node "$lab/summary.mjs" $results $poses
node "$lab/browser.mjs" $results $poses
```

[pack.mjs](pack.mjs) 只向新目录写入白名单文件。[identity.mjs](identity.mjs) 要求 Node 版本和内容指纹一致。[bake.mjs](bake.mjs) 与 [witness.mjs](witness.mjs) 的 Node 取样保留第二轮进程内的动作层观测入口。请按脚本各自用新进程运行，避免在注册入口之前加载人物模块。网页测试依赖本地 Playwright、Edge 和 WebGL2。未运行全仓 npm 测试或既有专项写入脚本。
