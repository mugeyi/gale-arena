import { pathToFileURL } from 'node:url'
if (import.meta.main ?? import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const [major, minor] = process.versions.node.split('.').map(Number)
    if (major < 24 || (major === 24 && minor < 2)) throw Error('策略工具需要 Node.js 24.2 以上版本')
    const { main } = await import('./strategy/cli.js')
    await main(process.argv.slice(2))
  } catch (err) {
    console.log(JSON.stringify({ error: err.message, ...err.bill }))
    process.exitCode = 1
  }
}
