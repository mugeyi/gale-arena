# 《将弈》本地策略联赛

当前赛事格式 `gale-cup/11`，策略接口 `gale-plan/11`，模拟规则 `gale-m4/4`。20 Hz 固定步长，每半秒一次命令。每方都可以启用 planner，默认每拍静态预算 1048576。显式启用 [expanded](V30.md) 后为 2097152。未启用 planner 时沿用 262144。无需联网、密钥或额外软件服务。

新赛程可用旧策略，未声明的换装偏好按自动执行。单局偏好不覆盖联赛报名文件。新赛程按本版本重新计算，成绩不与旧规则混排。

开发自测可用 [v28 作者工具](V28.md) 指定对手和赛程，按双向组续跑并追踪多个单位。自测目录中的 `summary.json` 汇总练习成绩。独立核验请对相应的 `cup-*.json` 使用 `cup.js verify`。报名、调参和自测资料均与独立盲测隔离。

## 现行内核与封存赛事

原 M4.2 已完成多排转向换排、定点守位并队、连续转向回正和步行局部绕行。局部路线受通行空间限制，步行正向行军也可能改变。详见 [STRATEGY.md](STRATEGY.md)。单场 v11、扩展容量 v12、战术状态 v13、算法状态 v14、协同状态 v15、扩容 v16 和个人战果 v17 从第 0 步起保存 `combatVersion: 2` 与 `movementVersion: 1`，导入先复算，再按本场规则续演。主工程和新包拒绝 v2–v10 及缺少版本标记的中途文件。

赛事文件与单场战报分开识别。`gale-cup/11` 只接受 `gale-plan/11` 与 `gale-m4/4` 的组合，使用战斗 V2。战斗 V2 的 cup/5 配 plan/5、cup/6 配 plan/6、cup/7 配 plan/7 均按原上限与计费复算，均不能使用 planner。cup/8 配 plan/8 可用原算法指令。cup/9 配 plan/9 增加 `planner.coordination`。显式声明 `planner.capacity` 需要 cup/10 或更高版本，cup/10 配 plan/10 仍可复算。[个人战果](V32.md)需要 cup/11。使用新能力请从主工程赛程或独立包 examples/benchmark.json起步。旧赛事 cup/1–4 请在隔离的旧环境复算。最近一代旧赛事的标识为 `gale-cup/4`、`gale-plan/5`、`gale-m4/3`。旧版 Gale-Strategy-Kit.zip 与 M42-r2 共用这三个历史标识。赛事不包含单场移动版本，策略指纹只覆盖策略内容。相同标识不能证明新旧内核一致。现行 verify 会复算整份赛事并拒绝不一致结果，即使一致也不能反推来源。封存成绩请用生成时的包复算，保留原 ZIP 和成绩。新比较应统一使用本版，并将 KIT-MANIFEST.json 和运行时版本与赛事一起保存。不要合并两个版本的成绩。

## 给策略作者

将 [STRATEGY.md](STRATEGY.md) 和下面这段任务交给各位作者。如需本地自测，可给同一份 Gale-Strategy-Kit-v34-CombatV2-r1.zip。开发包包含命令行模拟器及公开示例，不含网页。使用 Node.js 24.2 或更高版本，无需安装依赖。实测 Node 26.14.0。

> 请按照附带的策略接口 v11 独立设计一套《将弈》指挥策略。比赛地图为《长风隘》（Gale Pass）。只交付一份 UTF-8 JSON，不要附带可执行代码。使用全新名称。考虑六套满编编制和标准、坡地两种规则。主帅和骑兵均可失马，失马生还者起身后保留原身份，仍可单独受令。对手与正式种子未知。目标是循环赛累计积分最大化。每组同编制同种子换边，胜 3 分、平 1 分、负 0 分。双方均可用相同的公开观测和算法预算。可用包内 TOOLS.md 查阅搜索、协同与预测示例，或从 examples/search.source.json 了解全军搜索与逐人选令。交付前用 node strategy.js check 核验正式文件。请自行检查优先级、主帅命令和兜底规则。

以下路径均指主工程。独立包请从 examples/basic.json 开始，详见[快速开始](KIT.md)。

- 起步可复制 example.json、[失马编组示例](mount-plan.json)、[弓兵换装示例](bow-plan.json)、[枪骑偏好示例](ride-plan.json)或[接敌时机示例](ride-initiative.json)。[双翼·斜退](wheel-plan.json)与编号 1 的开局相同，仅为骑乘枪骑增加有限时长的脱离命令。完整程序、条件、观测、编组和限制见 STRATEGY.md。注册只接收 name、rules 和可选的 program、unitProgram、planner。单份文件上限 131072 字节，有 planner 时为 524288 字节。检查文件会显示静态成本与 SHA-256 指纹。
- 内置编号 0 至 11 为铁壁推进、双翼奔袭、诱敌回射、游阵应变、纵深反击、机动补位、择机增援、侧翼重整、步骑轮换、依阵回射、盾枪合阵、审势合阵。
- 编制顺序为刀盾、枪兵、弓手、枪骑、弓骑，另含主帅。

|代号|编制|人数|
|---|---|---|
|standard|均衡|14、12、10、7、6|
|infantry|步兵偏重|18、16、10、3、2|
|mounted|骑兵偏重|10、8、10、11、10|
|bows|弓手偏重|10、8、18、7、6|
|line|厚阵长弓|14、12、18、3、2|
|mixed|步弓协同|14、12、14、5、4|

## 命令行

在主工程根目录运行。V34 独立包改用 node strategy.js cup，空赛程位于 examples/benchmark.json。输出文件需使用新名称，避免覆盖历史记录。示例依次检查、建赛、复算、导出第 1 组换边战报。verify 和 replay 都会完整复算赛事。若只想快速看一组，网页在首次导入复算后可以逐组查看。

```powershell
node cup.js check example.json trend.json
node cup.js run cup-v2-small.json my-cup.json example.json trend.json
node cup.js verify my-cup.json
node cup.js replay my-cup.json 1 my-match.json --swap
```

[cup-v2-small.json](cup-v2-small.json) 的 entries 是空数组，直接把上述末尾两份示例替换为两位作者的 JSON。也可以在 entries 中填内置编号或完整策略对象，命令行外部文件追加在这些选手之后。命令行不会把赛事 JSON 中的字符串当路径读取。退出码 1 表示失败。

```json
{
  "format":"gale-cup/11",
  "api":"gale-plan/11",
  "rules":"gale-m4/4",
  "entries":[0,1],
  "fields":["standard","mixed"],
  "seeds":[1201,1202,1203],
  "slopes":false
}
```

上面是 V2 自定义赛程。可直接执行 `node cup.js run cup-v2.json v2-local.json` 跑一组内置换边赛。主工程六份赛程均使用 V2。执行 `node cup.js run cup-demo.json demo-local.json example.json trend.json` 可运行 36 组。限制为 2 至 16 位选手、1 至 64 个不重复的 uint32 种子、1 至 6 个互异编制，每次最多 2048 组。标准和坡地分别建赛。建议先公开训练用种子，正式对比前锁定策略指纹和赛程，再用未参与调参的多批种子检验。不同赛程的总积分不可直接比较。

### V2 人马三方赛

```powershell
node cup.js check mount-plan.json
node cup.js run mount-cup.json local-mounts.json mount-plan.json
node cup.js verify local-mounts.json
node cup.js replay local-mounts.json 1 local-replay.json --swap
```

[赛程](mount-cup.json)中已有 0 铁壁推进和 1 双翼奔袭，命令行追加[离鞍归列](mount-plan.json)。均衡、骑兵偏重各用两个种子，共 12 组 24 场。复算后可以从网页跟踪所选方第一次失马、首次恢复作战或主帅失马。一个人的装备变化、受伤、失马与再编组沿用同一个人 ID。旧赛制不会补出人马分离数据。

### V2 弓兵换装三方赛

```powershell
node cup.js check bow-plan.json
node cup.js run bow-cup.json my-bows.json
node cup.js verify my-bows.json
```

[演示赛程](bow-cup.json)内嵌一份“归弦”，另有内置编号 0 和 1。在均衡、骑兵偏重上各用 17、53 两个种子，合计 12 组、24 场。修改独立的 `bow-plan.json` 后，可用 `node cup.js run cup-small.json my-new.json bow-plan.json example.json` 测试自己的版本。将完整成绩文件导入网页可查看三维回放。

## 网页

1. 完整项目执行 npm.cmd start，打开 http://127.0.0.1:5173/ 。左上角「策略联赛」会暂停当前战局。默认勾选铁壁、双翼，可取消。导入策略支持多选，若与现有策略完全一致会勾选原项。选编制、输入逗号分隔的种子、选坡地开关，再开始联赛。
2. 后台工作线程逐组运行。停止会丢弃本轮进度，保留上次完成的结果。关闭弹窗不停止联赛。刷新页面前请导出，浏览器不自动保存。
3. 积分榜按编制筛选。展开矩阵，点击行与列的交点筛选两位选手。对手与胜平负筛选只影响下方分析及记录。伤害按剩余生命封顶，兵种条相对于当前最高项，主帅受伤统计为全部受击累计，箭的发射数可能含终局仍在飞行的箭。汇总用每组第一局，换边不重复累计。
4. 赤旌或苍羽按钮选择当前分析策略的阵营，进入三维回放。帅受击按钮按所选方执赤旌定位首次受伤。新赛事还会按当前选手统计枪骑换剑、回枪、中断和小盾格挡。有换剑记录时可直接跳到首次剑盾就绪，当前选手执赤旌，阵营互换时按原队内编号跟拍。弓手和弓骑另列换剑完成数 / 开始数、近战命中、近战有效伤害、完成回弓及恢复射击次数，弓骑还列小盾格挡。出现命中后，可从当前筛选下首个有记录的组跳到个人首击。载入会替换当前单局，有需保留的单局请先导出。回到策略联赛仍可切换组别。
5. 「导出赛事」保存完整参赛策略、指纹、成本、赛程、逐组指标、双向终态和事件摘要及排名。「导入并复算」接收该文件，最多 64 MiB。网页的「对战配置」导入的是单局战报或单份策略。两种文件用途不同。

现行赛事的 `rows[].sides[].mounts` 内，`lost` 是倒地的坐骑数，等于失马当步仍生还的 `fallen` 加人马同亡的 `joint`。人先阵亡的 `loose` 单列。前述 `fallen` 又分成已起身的 `recovered`、起身前阵亡的 `interrupted` 和比赛结束时仍在起身的 `stillDown`。起身后放箭或近战命中过的唯一人数为 `fought`，不计失马前放出的箭。跳转看 `firstFall`、`firstAction`、`captain`。坐骑实际损失的生命记入攻击方的 `horseDamage`，不加到人员伤害上。

每条 `rows[].sides[]` 从 M4.2 起提供 `bows.bow` 与 `bows.rider`。其中 `draw`、`sword`、`bow`、`lost` 分别计拔剑开始、换剑就绪、回弓就绪和交接中断。一次回弓后首次出箭才计一次 `resumed`。近战的 `hits`、`damage` 与远射分开。跳转字段为 `first`、`firstCut`、`firstReturn`、`firstShot`，值是原场的步号和单位 ID，未发生时为空。历史赛事保留各自的指标集合。

## 公平与复算边界

- 指纹输入为 `[program 或空数组, rules]`，提供 unitProgram 时追加该数组，提供 planner 时最后追加该对象。对象键递归排序，数组顺序保留。旧输入的指纹不变。名称、空格、对象键顺序不影响指纹。拒绝同名及重复指纹。不同写法的等价策略仍有可能重复。
- 每组两局均从独立初始状态运行，不共享记忆。核对换边胜方、原因、结束步、逐人兵种、生命、坐标、死亡步、交接进度、疾驰计数、换装事件和坐骑关联、生命与离场状态，重编号后比较含步号的事件多重集。同一步的写入顺序可因阵营而异。另对两个方向各自的完整有序事件及含记忆、决策、单位、坐骑、在途箭、事件、结果的报告计算 SHA-256。镜像不符时整届中止。
- 名次只按积分，同分并列。单帅阵亡当步负，双亡和超时均平，末步死亡优先。格式、规则或接口版本不匹配会拒绝。复算检查记录与内嵌输入的一致性，不能证明作者身份或赛程事先未被更换。导出赛事会包含所有参赛策略，请在本地保管。
- 本平台只执行受限 JSON。开发包用于自测，裁判应在自己的项目中仅载入作者的 JSON。不会安装作者提供的依赖，也不接入在线模型。
