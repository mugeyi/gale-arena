# 战斗 V2 回退手册

## 适用范围

发现同一输入复算不一致、换边异常、旧档受损、正式观战崩溃或明显影响对局的故障时，先导出战报、赛事 JSON 和复现步骤。记录编制、双方策略、种子、坡速、发生步、Node 和浏览器版本。保留本版 ZIP 与 [验收索引](evidence.json)。开关只管新局。已经导入的战报、已生成的赛事和已分发的 ZIP 始终使用各自版本。

## 切回 V1

1. 暂停新建赛事。保存未导出的对局。查看工作树，先核对 [唯一开关](../combat-v2/version.js) 和[单行补丁](default-v1.patch)。本轮验证过的 V2 开关文件 SHA-256 为 `ea101f639cf3fcc3a712cdbcaef18877317992ebca3ee5b1230092c382311902`。以下命令在项目根目录执行。

```powershell
git status --short -- combat-v2/version.js
Get-FileHash -Algorithm SHA256 -LiteralPath combat-v2/version.js
git apply --check combat-acceptance/default-v1.patch
if ($LASTEXITCODE -eq 0) { git apply combat-acceptance/default-v1.patch }
```

2. 确认仅 `newCombatVersion` 由 2 变为 1。遇到上下文变化时先核对其他窗口的修改，保留两套实现、轨迹表、战报解析和赛事复算入口。无需重置分支、撤销动作资源或删除文件。开关回退不会解除模块加载依赖。若故障发生在加载阶段，先在隔离副本恢复与验收指纹匹配的模块，再切换默认版本。
3. 完整刷新主页面、双窗和联赛页面，结束本窗口持有的旧 Worker，重新启动本窗口的批处理。主界面重开应显示战斗 V1，导出 v10。网页新联赛应为 `gale-cup/4` 与 `gale-m4/3`。命令行使用 `cup-small.json` 追加两份策略，或原 V1 的完整赛程。明确选择 `cup-v2.json` 仍会运行 V2。
4. 用种子 17、内置 0 对 1、均衡、无坡速检查单场。回退后应与原 V1 相同。再导入 [v11 第 475 步](../.experiments/formal-v2-playback-1797721887474/v11-475.json)，推进一步仍应显示战斗 V2。重开回到 V1。要复算 V2 赛事仍保留 V2 包。面向作者的 V1 新赛可改用封存的 M42-r2 包，禁止混排两版积分。
5. 单行切换后的模拟指纹为 `671ad97093d595e62b2da378658383b563ffa73e552af93016e707b78b772bc8`。它与接入前源码指纹不同，因兼容读取 V2 的代码仍保留。隔离演练复核了 V1 单局完整归档指纹 `712e2b4bcb8596bdd14024f8bf102f144b530883664a14f04f4479b02195719d`。战报指纹按读入后 `JSON.stringify` UTF-8 字节计算。

## 恢复 V2

排除故障后，确认文件仍只有这一个开关差异，再反向应用同一个补丁。刷新页面并重启对应任务，按[接入记录](INTEGRATION.md)复测。旧局保持原版。跨版本比较保留输入和各自成绩。

```powershell
git apply --reverse --check combat-acceptance/default-v1.patch
if ($LASTEXITCODE -eq 0) { git apply --reverse combat-acceptance/default-v1.patch }
node combat-acceptance/check.mjs
```

`check.mjs` 核对本次归档和源码指纹。后续修订导致指纹变化时，应为新修订另存验证证据。实际回退演练见[命令行与旧档](../.experiments/formal-v2-compat-1797721887470/results.json)，页面演练见[接入记录](INTEGRATION.md)。
