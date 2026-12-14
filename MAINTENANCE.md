# 原 M4.2 结项后的独立工程维护

2026-12-14。原 M4.2 已结项，原 M4 仍在进行。此次维护不占用阶段编号。后续安排以 [ROADMAP.md](ROADMAP.md) 为准。

## 本地基线

原目录及上级均未检测到 Git 仓库。已在 AIPK 根目录建立独立仓库，分支 main，无远程。保留换行字节，避免 Windows 自动转换导致旧文件 SHA-256 改变。初始提交 `a44c771b74008f6b60f473f11b03ff8d6d965201` 标记为 `m42-accepted`，内容是修改路线图之前的验收完成状态。已在空目录恢复并逐字节核对 3,422 个文件，差异 0。还保留已验证的本地 Git 包 `.git/m42-accepted.bundle`。两份记录都在同一台机器。

保留了既有证据、回归输入、封存内核、旧包和原有验收日志。依赖、临时运行目录、断点缓存、新生成的开发包、构建目录及常见凭据路径不参与新提交。未发现需保留在版本库外的真实密钥。恢复时推荐从项目根目录将基线导出到新目录，原工作区不受影响。还原后的副本需要按锁文件准备依赖。

```powershell
git bundle verify .git/m42-accepted.bundle
git archive --format=zip -o .work/m42-source.zip m42-accepted
Expand-Archive -LiteralPath .work/m42-source.zip -DestinationPath .work/m42-restored
```

在新克隆中如尚无 .work，可先用 `New-Item -ItemType Directory -Path .work` 创建。工作目录内的测试副本不能代替 Git 基线。

## 两套开发包与赛事复算

| 项目 | 封存版 | 现行版 |
|---|---|---|
| 文件 | Gale-Strategy-Kit.zip | Gale-Strategy-Kit-v24-M42-r1.zip |
| 包版本 | 24.0.0 | 24.0.0+m42.1 |
| ZIP SHA-256 | `d0498e79380c4e9962087dd614065458e74c6e035bfa6fdc32b619c9b110a9e2` | `4faf5db19e423103ab48b51a2d9d3a9ab9ed07ea2b5bca9801764a228e747b4f` |
| 用途 | 原 v24 验收复算 | 原 M4.2 结项后的独立自测和策略评审 |

现行包内 KIT-MANIFEST.json 的 engine 为 `26571bdc95fc644b44c7d67b658b894b06352cd9845a44d23a3d99fb19376f79`。重新压缩的文件时间可能不同，核对内核请看内容指纹。构建入口 [build-kit.ps1](build-kit.ps1) 调用 [清单生成器](kit-manifest.mjs)，从 CLI 入口跟踪相对模块导入，保留所有原公开样例，补入 bypass.js、共享依赖检查及 [KIT.md](KIT.md)。同名 ZIP 已存在时停止，不覆盖。首次从源码构建可运行 `./build-kit.ps1`。

[策略说明](STRATEGY.md)和[赛事说明](ARENA.md)已同步。新旧包同用 gale-plan/5、gale-cup/4 和 gale-m4/3。单场 v10 有独立的移动规则信息，历史中途文件的歧义仍按[续演说明](RESUME.md)处理。赛事文件没有该信息。封存 sample.json 的 12 组 24 场能在两版完整复算，不能推广到所有旧赛事。保存成绩时应同时保留包清单与 Node 版本。历史成绩有差异时用原包复算，不重写原哈希、不跨版本合并。

## 缓存与验收隔离

- [共享模块](source-inputs.js)对本地相对导入递归计算文件 SHA-256，包含文件名和内容，额外纳入声明移动版本的 replay.js。覆盖现有静态导入及字面量动态导入。以后若增加计算生成的路径，仍需像 league.js 和 bow-study.js 一样显式提供入口。Node 版本、实验条件和浏览器版本按各入口参与核对。
- league、ride-parity、mount-study、mount-balance、wheel-trial、bow-study 将新数据写入 .experiments 下的各自目录。现行联赛实验的完整输出为带 fingerprint 和 all 的对象，普通单局与公开赛事 JSON 结构不变。联赛与浏览器断点不匹配会忽略旧进度，四个分组实验拒绝不匹配的断点。校验双端成绩要同时验证浏览器和 Node 来源。无版本指纹的 v15/v16 扩展记录不能直接混入现行实验。
- mount-probe 使用封存的 v23 模拟和原始轨迹，单独校验实际依赖与输入行。旧版专用复核保留原哈希算法。未重跑正式联赛、调参实验或帧率测试。
- [隔离执行器](audit-run.mjs)在 .work 内使用副本运行会写文件的测试。封存复核使用 mounts-v24/kit 的实际文件及 m42-accepted 中四个实验脚本，核对原 ZIP、源文件及结果哈希。需要本地 Git 和基线标签。旧对照 turn-trial.js 原先遗漏关闭后来加入的绕行，造成旧侧 191 步到位、128 受阻人步。仅在改前分支恢复原规则，复核回到 200 步未到位、277 人步。未改动游戏内核。

## 回归结果

环境为 Windows，Node 26.14.0、Edge 159.0.4402.55。按项目根目录执行，现行包测试依赖本机 tar.exe 解压。无需外部服务。

| 入口 | 实测 |
|---|---|
| `npm.cmd test` | 维护前后原有 13 个测试程序均通过，现行入口隔离测试输出。 |
| `npm.cmd run test:m42` | 5 项通过。七列双排 51 步、十四列单排 81 步，均零受阻。转向网页与无头 8 对一致。30251 在 468 步到齐，枪兵受阻 194 → 49 人步。八组并队、回正 211、绕行 150、正向 −30 米 403 和续演 38 条均通过。 |
| `npm.cmd run test:history` | 原封存断言通过。含原 1,728 场双端记录的摘要核对、历史事件跳转、样例、并队以外的历史场景和画面既有记录。只核对已有性能记录。 |
| `npm.cmd run mount-kit` | 旧 ZIP 哈希、44 个文件、6 份文档策略、封存样例赛和重放结果通过。 |
| `npm.cmd run test:kit` | 从交付 ZIP 解压至工程外随机空目录。49 个文件、27 份策略输入、单局、1 组双向赛及复算、4 个场景共 8 条换边续演均通过，终局战报与主工程一致。 |
| `npm.cmd run test:inputs` | 在副本分别改动 bypass.js、移动版本、orders.js、terrain.js，6 个入口共 24 次失效及还原通过。新增相对依赖自动纳入，四类旧断点、过期浏览器和 Node 结果均拒绝。 |

当前包适用于外部作者离线编写和自测 JSON 策略。正式对照请统一包指纹，裁判仅导入策略 JSON。本轮未接入用户保管的外部策略。
