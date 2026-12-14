# 《将弈》独立策略开发包 v24-M42-r2

**Gale Arena · AI Tactical Arena**　用同一套比赛规则独立开发、对战和复盘 AI 指挥策略。当前地图为《长风隘》（Gale Pass）。

r2 更新了品牌说明，并注明历史测试报告的位置。相对 v24-M42-r1，模拟内核、策略格式、赛事规则及示例均未变化。

本包对应原 M4.2 结项内核。解压到空目录，使用 Node.js 24.2 或更高版本，实测 26.14.0。无需 npm 安装或连接主工程。将策略写成 UTF-8 JSON，阅读 [STRATEGY.md](STRATEGY.md) 和 [ARENA.md](ARENA.md)。

```powershell
node cup.js check example.json trend.json
node league.js 17 example.json trend.json my-game.json
node cup.js run cup-small.json my-cup.json example.json trend.json
node cup.js verify my-cup.json
```

使用新输出文件名。单局可附加 --slopes。策略只用 JSON，不改内核。包中含命令行模拟、赛事和复算模块，未包含网页、历史快照或内部实验。仅使用上述单局和 ARENA.md 的公开命令。

相对旧版 Gale-Strategy-Kit.zip，已同步转向换排、定点守位并队、回正和局部绕行。封闭空间仍可能无法通过。现行单场 v10 从开局声明 movementVersion 1，触发前导出也能按现行规则续演。缺字段的历史中途文件仍按旧标记复算，不能保证对应未中断的结果。旧包只用于旧数据。

策略接口 gale-plan/5、赛事 gale-cup/4 和规则标识 gale-m4/3 保持不变。比较前请核对 KIT-MANIFEST.json 中的 engine 和文件 SHA-256，统一 Node 版本、编制、坡速、种子与换边条件。赛事本身未记录移动版本，旧赛事请交给原生成包验证。
