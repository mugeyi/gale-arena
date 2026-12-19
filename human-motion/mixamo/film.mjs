import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { exchanges } from '../v4/exchanges.mjs'
const cwd = '.work/mix/live'
const run = (...args) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...args], { cwd, stdio: 'inherit' })
const counts = Object.fromEntries(exchanges.map(([n, , , , count]) => [n, count]))
const shots = {
  walk: '刀盾兵   /   持盾行走 · 定速测试',
  run: '刀盾兵   /   奔跑',
  cutA: '刀盾兵   /   交叉斩',
  cutB: '刀盾兵   /   下劈',
  guardA: '刀盾兵   /   格挡受击',
  pikeA: '长枪兵   /   跨步刺击',
  bowRun: '弓兵   /   持弓跑动',
  draw: '弓兵   /   取箭与释放',
  greatA: '弓兵   /   大剑下劈',
  greatB: '弓兵   /   大剑低扫',
  charge: '枪骑兵   /   放平冲撞 · 原骑枪控制',
  point: '枪骑兵   /   主动刺击 · 原骑枪控制',
  mountedA: '枪骑兵   /   马背挥砍',
  bow: '弓骑兵   /   骑射',
  archA: '弓骑兵   /   马背挥砍',
}
const title = (label, x, color) =>
  "drawtext=fontfile='C\\:/Windows/Fonts/msyhbd.ttc':text='" +
  label +
  "':fontsize=21:fontcolor=" +
  color +
  ':x=' +
  x +
  ':y=13'
const parts = []
for (const [key, label] of Object.entries(shots)) {
  const n = counts[key] ?? { walk: 108, run: 100, bowRun: 80 }[key]
  const filters = [
    'pad=960:688:0:48:color=0x132330',
    title(label, 20, 'white'),
    title('将弈    /    0.5×', 800, '0xffd594'),
  ]
  run(
    '-framerate',
    '40',
    '-i',
    'new' + key + '0-%03d.jpg',
    '-frames:v',
    String(n),
    '-vf',
    filters.join(','),
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-preset',
    'veryfast',
    '-crf',
    '17',
    key + '.mp4',
  )
  parts.push("file '" + key + ".mp4'")
}
fs.writeFileSync(cwd + '/clips.txt', parts.join('\n'))
run('-f', 'concat', '-i', 'clips.txt', '-c', 'copy', '-movflags', '+faststart', 'battle.mp4')
