import { pathToFileURL } from 'node:url'
export async function launch() {
  // Unified CLI, with the same argv convention as the standalone match tools.
  try {
    const [major, minor] = process.versions.node.split('.').map(Number)
    if (major < 24 || (major === 24 && minor < 2)) throw Error('策略工具需要 Node.js 24.2 以上版本')
    const cmd = process.argv[2]
    if (cmd === 'match' || cmd === 'cup') {
      if (!process.argv[3]) throw Error('请提供种子或赛事子命令，详见 node strategy.js help')
      process.argv.splice(2, 1)
      if (cmd === 'match') await import('./league.js')
      else await import('./cup.js')
      return
    }
    const { main } = await import('./strategy/cli.js')
    await main(process.argv.slice(2))
  } catch (err) {
    console.log(JSON.stringify({ error: err.message, ...err.bill }))
    process.exitCode = 1
  }
}
if (import.meta.main ?? import.meta.url === pathToFileURL(process.argv[1] ?? '').href)
  await launch()
