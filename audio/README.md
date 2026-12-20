# 长风隘 · 主战场声音

主战场和从这里进入的战报回放共用这套声音。按 M 或点喇叭开启，旁边的箭头打开音量面板。配乐、兵器、人声、环境四路音量在本机同一站点保存。每次新开页面都从静音开始。六个 Ogg Vorbis 文件合计约 2.7 MB，首次开声时从本机加载。运行时无需联网或额外工具。

## 从布阵到收兵

- **布阵与行军。** [长风隘](pass.ogg) 以拨弦引出笛声，低弦和锣声托底。[山风](wind.ogg) 独立循环，骑兵和步兵移动时，分别按镜头附近一名骑手和一名步兵的步态发声。
- **交锋。** 首次放箭、伤人或伤马后渐入[战斗配乐](battle.ogg)。两段原创配乐同为每分钟 100 拍，4/4 拍，32 小节，时长各 76.8 秒。两轨同步启动，交锋时加强战鼓、跳弓与号角。连续五秒战局时间没有上述事件就回到行军段。倍速改变动作和战况的推进速度，配乐保持原速。
- **近战。** 出招锁定方向时播放挥动声和间歇发力声。枪骑准备冲锋会触发单人战吼。步兵起手时，本方九米内含本人有六名生还者才会触发群呼。声音有各自的播放间隔。刀盾交击、未造成伤害的盾面抵挡、枪刺、冲击、箭入盾和直接命中分别选音。挡住仍扣血、只伤坐骑都不会触发直接受伤的痛呼。阵亡单独处理。
- **跟拍与回放。** 相同类别优先跟拍对象，再按主帅和距离加权。左右声像随镜头朝向，远处声音衰减并削弱高频。动画显示到命中步才响。战斗事件在模拟步后只读采集，按真实时间限制密度，暂停、切后台与跳转会淡出并丢弃旧声音。
- **终局。** 正常播放到结算才奏响短尾声，依据赛果选择[胜负已定](victory.ogg)或[平局收兵](return.ogg)。直接定位终局或再次打开统计不会重播。

声音由 [audio.js](../audio.js) 混合。[cues.js](cues.js) 读取 `events`、当步 `notes` 和动作时钟，接到 [main.js](../main.js) 的观战循环。[field.ogg](field.ogg) 里有 19 类、68 段声音，[clips.js](clips.js) 记录每段的起点和长度，单位为秒。替换片段后须同步索引。该目录不参与对局判定和独立策略包构建。

## 素材来源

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

## 验证

在根目录执行 `npm.cmd run test:audio`。脚本在本机临时端口打开无头 Edge，读取游戏输出到扬声器之前的数字信号，不读取麦克风或系统声音。每次写入新的 `.experiments/formal-v2-audio-*/`，包含运行时、内核和输入指纹、结果及界面截图。

固定输入为种子 17、铁壁推进对双翼奔袭、默认均衡满编、标准行军。检查事件分类、左右声像和距离、音频解码、音量设置、暂停和静音、模拟页面隐藏、慢放首箭、快进、跳转以及带声音的网页终局报告与 Node 结果一致。平局尾声使用独立的观战输入检查选曲。音频调度受镜头、帧率、速度和设备影响，不保证不同设备输出相同采样或声部数量。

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
