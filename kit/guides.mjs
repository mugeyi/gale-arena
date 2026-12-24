import { readFileSync } from 'node:fs'

// Reuse the maintained interface and authoring chapters, without distributing past release notes.
function chapter(file, heading) {
  const text = readFileSync(file, 'utf8').replaceAll('\r\n', '\n')
  const start = text.indexOf('## ' + heading + '\n')
  if (start < 0) throw Error('Missing guide chapter ' + heading)
  return text.slice(start).trimEnd()
}

function adapt(text) {
  return text
    .replaceAll('strategy/', 'examples/')
    .replaceAll('node league.js ', 'node strategy.js match ')
    .replaceAll('node cup.js ', 'node strategy.js cup ')
    .replaceAll('](AUTHORING.md', '](TOOLS.md')
    .replace(/\]\((?:V\d+|ARENA)\.md\)/g, '](TOOLS.md)')
    .replaceAll('cup-v2-small.json', 'examples/benchmark.json')
    .replaceAll('cup-small.json', 'examples/benchmark.json')
    .replaceAll('example.json', 'examples/basic.json')
}

const reference = chapter('STRATEGY.md', '提交约定')
const strategy = readFileSync('STRATEGY.md', 'utf8')
const intro = strategy.slice(strategy.indexOf('可以把这份文档'), strategy.indexOf('## 提交约定'))
if (!intro.includes('131072')) throw Error('Missing strategy introduction')
export const guide =
  adapt(
    [
      '# 将弈 · 官方策略指南 · gale-plan/11',
      '从 [工具指南](TOOLS.md) 编译源码，或直接编写正式 JSON。下文 v2、v8 等章节编号记录能力加入时间，当前统一提交 v11 接口。标有 research/ 的案例仅在可选研究包中提供。',
      intro.trim(),
      reference,
      chapter('V32.md', '启用与时间'),
    ].join('\n\n'),
  )
    .replace('六份新赛程可导入旧策略', '当前赛程可导入旧策略')
    .replace(/\[([^\]]+)\]\(([\w-]+\.json)\)/g, '$1（research/$2）')
    .replace(/^(?:- .*node matchups\.js .*\n)/gm, '')
    .replace(/历史命令 node withdraw\.js.*$/gm, '')
    .replace(/(?<!\/)(ride-initiative|wheel-plan|early|route)\.json/g, 'research/$1.json') + '\n'

export const tools =
  adapt(
    [
      readFileSync('kit/tools.md', 'utf8').trimEnd(),
      chapter('V37.md', '查一次射击和一次破防'),
      chapter('V36.md', '首命中、个人阵位和协同诊断'),
      chapter('AUTHORING.md', '从一份可运行的策略开始'),
      chapter('V29.md', '选择战术计算模块'),
      chapter('V31.md', '从失败组回到第一次受伤'),
      chapter('V33.md', '从冲锋路线查到起手'),
    ].join('\n\n'),
  )
    .replaceAll('trend.json', 'examples/basic.json')
    .replace('V31 不增加战斗中的个人战果字段。', '启用 planner.feedback 后可读取本人上一拍战果。')
    .replace('my-flank.json formation.json', 'my-flank.json examples/basic.json')
    .replace('除帮助外', '除帮助、match 和 cup 外') + '\n'
