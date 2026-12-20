# 《将弈》独立策略开发包 v24-CombatV2-r2

**Gale Arena · AI Tactical Arena**　用同一套比赛规则独立开发、对战和复盘 AI 指挥策略。当前地图为《长风隘》（Gale Pass）。

本包只运行战斗判定 V2。策略接口仍为 `gale-plan/5`。请保留目录结构，`combat-v2/` 含运行所需的规则和轨迹表。

解压到空目录，使用 Node.js 24.2 或更高版本，实测 26.14.0。无需 npm 安装或连接主工程。将策略写成 UTF-8 JSON，阅读 [STRATEGY.md](STRATEGY.md) 和 [ARENA.md](ARENA.md)。

```powershell
node cup.js check example.json trend.json
node league.js 17 example.json trend.json my-game.json
node cup.js run cup-v2-small.json my-cup.json example.json trend.json
node cup.js verify my-cup.json
```

使用新输出文件名。单局可附加 --slopes。策略只用 JSON，不改内核。包中含命令行模拟、赛事和复算模块，未包含网页、历史快照或内部实验。仅使用上述单局和 ARENA.md 的公开命令。

新单场使用 v11，开局声明 `combatVersion: 2`、`movementVersion: 1`。请用本版续演。本包拒绝 v2–v10、缺版本字段的中途战报和实验格式。旧档请在隔离目录使用生成时的包复算。原 M4.2 的转向换排、并队、回正和局部绕行继续有效，封闭空间仍可能无法通过。

新赛事使用 `gale-cup/5` 和 `gale-m4/4`。两名自定义选手用[空赛程](cup-v2-small.json)，内置对局可用[示例赛程](cup-v2.json)。另四份赛程 `cup-small.json`、`cup-demo.json`、`mount-cup.json` 和 `bow-cup.json` 也已升级。旧赛事 cup/1–4 不可导入。旧策略可以作为新赛程的参赛输入，成绩须重新计算。比较前核对 KIT-MANIFEST.json 中的 engine 和文件 SHA-256，统一 Node 版本、编制、坡速、种子及换边条件。
