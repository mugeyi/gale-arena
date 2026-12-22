import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const [plan, dir, seeds, stop, ...rest] = process.argv.slice(2)
if (
  !seeds ||
  rest.length ||
  !/^\d+(,\d+)*$/.test(seeds) ||
  (stop !== undefined && !/^[1-9]\d*$/.test(stop))
)
  throw Error('node arena/batch.mjs 策略 新目录 种子列表 [暂停组数]')
const cli = fileURLToPath(new URL('../strategy.js', import.meta.url))
execFileSync(
  process.execPath,
  [
    cli,
    'test',
    plan,
    dir,
    '--against',
    Array.from({ length: 12 }, (_, i) => i).join(','),
    '--seeds',
    seeds,
    '--terrain',
    'flat,slopes',
    '--jobs',
    '2',
    ...(stop ? ['--stop-after', stop] : []),
  ],
  { stdio: 'inherit' },
)
