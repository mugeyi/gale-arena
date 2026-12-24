# 长风隘 · 勃艮第军阵

主战场和战报回放共用这套声音。按 **M** 或点喇叭开启。喇叭旁的箭头展开配乐、兵器、人声和环境四路音量。浏览器按站点保存音量，新页面默认静音。首次开启时从本机加载六个 Ogg Vorbis 文件，共 3,431,486 字节，游戏运行时不调用生成服务。

## 从布阵到收兵

创作背景为公元 1470—1480 年的西欧。以勃艮第军队为主，参考法国军队的行军与号令、米兰板甲的金属质感和瑞士步兵的长柄武器。曲目为游戏原创，采用时代风格的配器和现代立体声混音，未按特定史料复原乐谱。双方共用声音规则。

| 曲目 | 时长 | 听到的时机与声音 |
| --- | ---: | --- |
| [隘口晨哨](pass.ogg) | 63.62 秒 | 布阵、行军。鲁特琴和低弓弦打底，木笛与提琴交替应答。 |
| [勃艮第战鼓](battle.ogg) | 80.16 秒 | 画面出现放箭、伤人或伤马时进入。军鼓引出急促弓弦，肖姆管和铜管轮流接过旋律。 |
| [军旗高扬](victory.ogg) | 6.4 秒 | 分出胜负，短促的号角和军鼓收束。 |
| [暮色休兵](return.ogg) | 6.6 秒 | 超时或双方主帅同亡，弓弦、拨弦和木管安静落下。 |

两首主曲速度不同。首次交战从战鼓开头渐入，连续五秒战局时间无放箭或伤害就回到行军曲。两首各自记住上次离开的位置。[隘口山风](wind.ogg)独立循环，交战时减弱。倍速改变动作推进速度，音乐保持原速。暂停与静音后续播保留进度，切后台淡出。跳转清掉旧声，按落点之前的可见战况重新选曲。正常播放到终局才奏尾声。

## 在场上辨认声音

- **射击。** 弓弦释放、飞行、箭入盾和直接命中分开发声。飞行至少六步并在中途仍然在场的箭，取其当步轨迹和飞行方向计算左右声像。射偏也可能听见掠过声，只有实际命中才播放撞击声。
- **近战。** 挥动与命中分开。利刃击盾突出金属声，长柄抵盾和无伤挡住突出木盾闷响。枪杆接触、枪尖刺击、迎击与冲锋、刀刃落在护甲上的声音各有区别。抽剑和收换兵器独立触发。
- **士兵。** 冲锋准备触发单人战吼。步兵出招时，九米内连本人有六名存活友军才有机会触发群呼。发力、受伤和倒下分别选音。只伤马、盾挡后扣血及当步阵亡都不会追加普通痛呼。全为无台词人声。
- **行进。** 选取跟拍或邻近的一名步兵和一名骑手，按画面步态触发脚步、蹄声，间隔混入活动甲片与鞍具声。战马冲锋时喷鼻，倒地或离主时嘶鸣。
- **混音。** 优先跟拍者、主帅及近处动作。远处声音衰减并削弱高频。按真实时间限制同类密度，同类最近使用的一半变体暂不重播。群呼、战吼和重冲击短暂压低主曲，给关键动作留出空间，四路音量设置保持原值。

## 素材与接入

本版的配乐、人声、拟音和山风均来自 OpenAI Sound 为本项目生成的新素材。按用途试听选段、分层混合、调整响度和首尾衔接，再用 FFmpeg 转为 48 kHz Vorbis。四段音乐与风声保留双声道。[field.ogg](field.ogg) 是单声道片段库，由游戏按镜头定位。替换片段须同步更新 [clips.js](clips.js) 里的秒数索引。

| 类别 | 片段数 | 内容 |
| --- | ---: | --- |
| 人声 | 28 | 群呼 3、战吼 3、发力 10、受伤 8、倒下 4 |
| 近战和换装 | 31 | 交击 5、抵盾 4、劈砍 5、枪刺 4、重撞 3、枪杆 3、挥动 3、拔剑 2、收换 2 |
| 远射 | 12 | 松弦 4、掠过 2、命中 3、箭入盾 3 |
| 环境与移动 | 31 | 马嘶 3、喷鼻 4、甲片 4、马具 2、落地 4、马蹄 8、脚步 6 |

## 验证

执行 `npm.cmd run test:audio`。脚本在回环临时端口打开无头 Edge，读取游戏送往扬声器前的数字信号，不读取麦克风或系统声音。每次在 `.experiments/formal-v2-audio-*/` 新建记录，保存输入、运行时、内核与资源指纹、输出测量和音量面板截图。

### 2026-12-24 · 西欧战场

起始基线为 `main@744b389`。在单独的 `codex/burgundy-audio` 工作树开发，主线更新后快进到 `main@2887ef2`，在 v37 上复验。以下链接指向当次的本地证据，常规克隆可用同一测试入口生成新记录。

| 依据 | 结果 |
| --- | --- |
| 源码核对 | [主循环](../main.js)在固定步后调用 [stepCues](cues.js)，绘制后交给 [Web Audio](../audio.js)。只读事件、动作、在途箭和步态，不改动模拟、策略、存档或赛事判定。 |
| 既有实测 | [2026-12-20 记录](#2026-12-20-交付记录)对应上一版声音和当时的内核，保留供追溯。 |
| 本轮新实测 | Windows，Node v26.14.0，Edge 159.0.4402.78。[核心](../.experiments/burgundy-core-v37.log) `npm.cmd test`、[网页 23 项](../.experiments/formal-v2-browser-only-1798082348385/results.json) `npm.cmd run test:browser` 和[声音专项](../.experiments/formal-v2-audio-1798082320019/results.json) `npm.cmd run test:audio` 均通过。 |
| 本轮新实测 | 均衡满编、标准行军、种子 17、铁壁推进对双翼奔袭。首箭第 209 步放出、第 214 步掠过、第 220 步命中。0.25× 回放到第 210 步画面显示放箭时出声。全部 102 段解码有信号，12 种宽度下音量控件与比分无重叠。验证了独立曲目进度、五秒切换、变体轮换、静音、后台、跳转、尾声及音量记忆。 |
| 本轮新实测 | 内核指纹 `293f931118270399874c0e993ffac0149e77a5e13d2d3fcb77abeb73130b7c57`。v37 原版 Node、改后 Node 和开声 Edge 第 2153 步报告 SHA-256 同为 `efdfce7e8c812255c45b0dc341184c900d1a1da91e39ea1ff8b0544a09a130ac`。 |
| 本轮新实测 | [29.7 秒观战试听](../.experiments/formal-v2-audio-1798082320019/Gale-Pass-Burgundy.mp3)来自同一输入，以默认音量、正常速度播放，行军后跟拍赤方 0 号。截取页面 Web Audio 的 48 kHz 立体声输出，首尾淡入淡出。 |
| 推断与边界 | 对局指纹对照只覆盖上述输入。平局尾声和五秒切换另用独立观战输入检查。声音调度随镜头、倍速、帧率和设备变化。未验证移动端、其他浏览器或实体扬声器。 |

## 上一版声音档案

以下来源和测试对应 [2026-12-20 版](https://github.com/mugeyi/gale-arena/tree/07826d692db42f260ded2cd94d870fcbe3147a63/audio)，仅用于追溯。该版六个 Ogg 文件均已替换。

### 旧版素材来源

配乐为本项目编写和混制。弦乐组、低音提琴、竖琴、长笛、圆号、鼓、锣、钹和铃使用 Versilian Studios 的 [VSCO 2 Community Edition](https://versilian-studios.com/vsco-community/) 单音，取自[采样库版本 4403009](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e)。另合成鼓膜低频、风声、挥动气流、弓弦和撞击瞬态。原始采样与下表 Freesound 录音均标注为 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。表内链接指向录音作者的发布页。收录时做了选段、变调、叠录、滤波、空间混响和电平调整。

| 游戏内用途 | 作者与原始录音 |
| --- | --- |
| 冲锋与群呼 | WelvynZPorterSamples · Male Yelling out a War Cry，无混响版 [1](https://freesound.org/people/WelvynZPorterSamples/sounds/621342/)、[5](https://freesound.org/people/WelvynZPorterSamples/sounds/621338/)、[7](https://freesound.org/people/WelvynZPorterSamples/sounds/621337/) |
| 出招、发力与喘息 | BaggoNotes · [ShoutingPunches_Male](https://freesound.org/people/BaggoNotes/sounds/718967/)，ale-batec · [Male Fight Grunts](https://freesound.org/people/ale-batec/sounds/511023/) |
| 受伤与倒下 | micahlg · male_hurt [3](https://freesound.org/people/micahlg/sounds/413177/)、[11](https://freesound.org/people/micahlg/sounds/413174/)、[12](https://freesound.org/people/micahlg/sounds/413173/)，elynch0901 · [Male Grunting In Pain](https://freesound.org/people/elynch0901/sounds/464486/)，vmgraw · [GRUNT 1](https://freesound.org/people/vmgraw/sounds/257710/) |
| 交击与换装 | Fenodyrie · [sword against sword](https://freesound.org/people/Fenodyrie/sounds/568790/)，SamsterBirdies · [Sword draw unsheathe](https://freesound.org/people/SamsterBirdies/sounds/581594/) |
| 弓弦和箭击 | Ali_6868 · [Bow Release](https://freesound.org/people/Ali_6868/sounds/384915/)，calvarychurchatlanta · [Arrow Release and Hit](https://freesound.org/people/calvarychurchatlanta/sounds/179996/) |
| 步伐与摔落 | aglinder · [Footsteps Dirt 01](https://freesound.org/people/aglinder/sounds/264469/)，Vrymaa · [Body - Fall, heavy dangerous](https://freesound.org/people/Vrymaa/sounds/734629/) |
| 蹄声与嘶鸣 | gbnelso · [HorseGallop1](https://freesound.org/people/gbnelso/sounds/684446/)，craigsmith · [G38-15-Perfect Horse Whinny](https://freesound.org/people/craigsmith/sounds/437110/) |

### 2026-12-20 交付记录

基线为 `main@22d5206ea2e83f7513bbca65b1c5a21b92fa1d6a`，工作树干净。以下路径指向本机留存的证据。

| 依据 | 结果 |
| --- | --- |
| 源码核对 | 主战场在 `step` 后读取当步记录，按 `poseTime` 播放。伤人和伤马分别读取事件数组下标 4 和 7。未修改模拟、策略、回放协议或赛事计分。 |
| 既有实测 | 未沿用旧音效验收结果。 |
| 本轮新实测 | Windows、Node v26.14.0、Edge 159.0.4402.72。通过 `npm.cmd test`、[网页回归](../.experiments/formal-v2-browser-only-1797753147458/results.json) `npm.cmd run test:browser` 和[声音专项](../.experiments/formal-v2-audio-1797753008775/results.json) `npm.cmd run test:audio`。六个音频文件解码成功，12 种窗口宽度下音量按钮与比分无重叠。0.25× 回放时，第 209 步首箭在第 210 步画面插值到位时发声。 |
| 本轮新实测 | 改前 Node、改后 Node 和带声音的 Edge 在第 2153 步的终局报告 SHA-256 均为 `efdfce7e8c812255c45b0dc341184c900d1a1da91e39ea1ff8b0544a09a130ac`。内核指纹均为 `2c5b482c66b6f468357da408736cd8b1963433ca5b729f53a1007e684a160b94`。 |
| 本轮新实测 | [实战试听](../.experiments/formal-v2-audio-1797753008775/gale-pass.mp3) 来自本机 5173 主战场的 Web Audio 输出。同一输入，默认音量与 1× 播放，第 355 步跟拍赤方 0 号刀盾兵。用 FFmpeg 转为 48 kHz 立体声 MP3，末尾淡出。 |
| 推断与边界 | 报告一致只覆盖上述输入。实测为游戏数字输出，未核对实际扬声器、耳机、其他浏览器及移动设备。 |
