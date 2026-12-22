# 赛事扩展包

解压到核心包旁，在含 strategy.js 的目录运行。输出文件和目录须为新路径。

```powershell
node strategy.js cup run arena/cup-v2.json tiny.json
node strategy.js cup verify tiny.json
node strategy.js cup replay tiny.json 1 first.json
node strategy.js cup run arena/mount-cup.json riders.json arena/mount-plan.json
node arena/batch.mjs examples/basic.json practice 17,19
```

cup-demo 为多编制，bow-cup 与 bow-plan 用于弓兵。batch 调用核心包对 12 个内置对手做平地和坡地换边自测。可先加第四个参数 1 只完成一组，再执行 node strategy.js resume practice。使用 node strategy.js failures practice 查看失利。开发自测不得计为正式盲测。
