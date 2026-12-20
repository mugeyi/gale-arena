# 《将弈》历史复算

网页、联赛命令和 r2 开发包只接受战斗 V2。需要核对旧档时，首选生成该文件的原包。完整 Git 仓库还提供下列隔离入口。

```powershell
npm.cmd run history:verify -- mounts-v24/sample-game.json
npm.cmd run history:verify -- m2-kit-check/my-cup.json
```

可传入多个路径。限单个 16 MB 以内的 UTF-8 JSON，支持单场 v2–v10 与完整赛事 cup/1–4。使用 Node.js、Git 和 tar。程序从提交 `6f1bf2a35adb6b0f2d1f80cbca80493234eeac12` 将对应源码提取到独立的 `.work/verify-old-*` 目录。确认内核 SHA-256 为 `b0b01af5ae19150135aa1357b0426f0265cf6df82d5fc9480445e1145ececfa6` 后，在该目录的模块中复算。成功时输出文件哈希、提交、内核指纹和 Node 版本。验证失败会退出并报错，工作目录自动清理。不会转换原件、导出新成绩或替换网页上的对局。

缺少移动版本的 v10 中途文件先前可能来自不同内核。结果一致只说明核对到了保存步。相同的赛事三元标识也无法证明来源相同。遇到差异请保留原包、运行时、输入和差异记录。不要通过改版本号让文件进入现行联赛。

## 原始资料

- [v1](v1/) 逐字节保存从根目录移出的两个旧判定模块及依赖旧规则的研究、测试与验收源码。原来的相对路径按当时的根目录布局保留。请在对应历史工作树执行，直接在此资料目录运行会缺少当时的同级依赖。
- [schedules](schedules/) 保存原有四份赛程。根目录同名赛程与独立包都已更新为 V2。赛程是比赛输入，完整成绩才适用于上面的复算命令。
- `npm.cmd run test:legacy` 和 `npm.cmd run test:legacy:m42` 在独立副本恢复原来 13 项核心检查和 5 项移动检查。后者用本地 Edge。封存数据核验使用 `npm.cmd run test:history`。检查均使用原始期望。
- 旧专项命令包含固定输出路径。根目录移除了这些 npm 快捷命令。用 `git show 6f1bf2a35adb6b0f2d1f80cbca80493234eeac12:package.json` 查阅当时的完整命令表。旧报告中的命令只适用于相应环境。

[本轮核验与版本边界](../COMBAT-V2-ONLY.md) · [当前联赛](../ARENA.md) · [开发包](../KIT.md)
