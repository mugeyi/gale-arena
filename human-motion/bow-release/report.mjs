// Run after check and capture. The table and the film must refer to the same pair of builds.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { output, sha } from './stage.mjs'

const read = (key) => JSON.parse(readFileSync(join(output, key + '.json')))
const source = read('source')
const film = read('film')
const tracks = read('tracks')
assert.deepEqual(tracks.failures, [])
assert.equal(film.reference, tracks.old)
assert.equal(film.version, tracks.build)
assert.equal(source.build, tracks.build)
assert.deepEqual(film.game, [source.previousGame, tracks.game])
assert.equal(
  film.frame,
  film.intervals.reduce((sum, s) => sum + s.n, 0),
)
const table = [
  [
    '规则',
    '分组',
    '场景',
    '编号',
    '版本',
    '动作层',
    '松指步',
    '呈现速度_mps',
    '相对偏航_deg',
    '步态',
    '鞍座相位_周期',
    ...['箭尾', '弦上交点', '箭尖', '弓把', '右手', '判定点'].flatMap((n) =>
      ['x', 'y', 'z'].map((k) => n + '_' + k + '_m'),
    ),
    '松指间距_mm',
    '松指后24ms间距_mm',
    '松指后32ms间距_mm',
    '首次超过0.1毫米的采样_ms',
    '换箭时轴向跳变_deg',
    '松指箭尖差_mm',
    '首步箭尖差峰值_mm',
    '下一步箭尖差_mm',
  ],
]
const format = (v) => (typeof v === 'number' ? +v.toFixed(7) : v)
for (const row of tracks.rows) {
  const { c, group } = row
  for (const [i, result] of [row.before ?? row.old, row.game ?? row.new].entries()) {
    const { summary: s, frames } = result
    const p = frames.find((x) => !x.dt)
    table.push([
      row.game ? '正式' : 'I',
      group,
      c.key,
      c.id,
      i ? '新' : '旧',
      p.clip,
      s.w,
      s.pace,
      s.yaw,
      s.gait?.map(([name, w]) => name + ' ' + w.toFixed(3)).join(' / ') ?? '步弓',
      s.phase,
      ...p.tail,
      ...p.string,
      ...p.tip,
      ...p.grip,
      ...p.hand,
      ...(p.projected ?? [null, null, null]),
      s.gap0,
      s.gap24ms,
      s.gap32ms,
      50 * s.separation,
      s.angle,
      s.tip,
      s.dynamic,
      s.one,
    ])
  }
}
assert(table.every((r) => r.length === table[0].length))
writeFileSync(
  join(output, 'releases.csv'),
  '\uFEFF' + table.map((r) => r.map(format).join(',')).join('\r\n') + '\r\n',
)
const summary = {}
for (const k of ['old', 'new']) {
  const samples = tracks.rows
    .filter((r) => r.group === 'reference')
    .flatMap((r) =>
      r[k].frames.filter((p) => p.dt >= 0 && p.dt < 1 && Number.isInteger(p.dt * 32)).map((p) => p.error),
    )
  assert.equal(samples.length, 512)
  summary[k] = {
    count: samples.length,
    mean: samples.reduce((a, b) => a + b, 0) / samples.length,
    max: Math.max(...samples),
  }
}
const evidence = [
  'check.mjs',
  'capture.mjs',
  'stage.mjs',
  'cases.mjs',
  'scene.mjs',
  'points.mjs',
  'report.mjs',
  '../sword-shield/rig.mjs',
  '../sword-shield/metrics.mjs',
]
const hashes = Object.fromEntries(evidence.map((f) => [f, sha(readFileSync(new URL(f, import.meta.url)))]))
writeFileSync(join(output, 'review.json'), JSON.stringify({ summary, hashes }, null, 2))
console.log(table.length - 1, summary)
