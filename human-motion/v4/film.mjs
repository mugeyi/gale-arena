import { execFileSync } from 'node:child_process'
import { writeFileSync, existsSync } from 'node:fs'
const cwd = '.work/human4'
const run = (...args) =>
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args], { cwd, stdio: 'inherit' })
const title = (text, x, c = 'white') =>
  "drawtext=fontfile='C\\:/Windows/Fonts/msyhbd.ttc':text='" +
  text +
  "':fontcolor=" +
  c +
  ':fontsize=26:x=' +
  x +
  ':y=16'
const clips = {
  walk: '刀盾兵  /  常步',
  run: '枪兵  /  跑动',
  guard: '刀盾兵  /  格挡',
  cut: '刀盾兵  /  蓄力与挥砍',
  pike: '枪兵  /  突刺',
  shoot: '弓兵  /  取箭至释放',
  ride: '骑兵  /  行进',
  lance: '枪骑  /  接敌',
  sabre: '骑兵  /  骑刀',
  horsebow: '弓骑  /  骑射',
  captain: '主将  /  骑乘',
  fall: '刀盾兵  /  受击倒地',
}
const input = (name) => ['-framerate', '20', '-i', name + '-%03d.jpg']
const enc = [
  '-c:v',
  'libx264',
  '-threads',
  '6',
  '-preset',
  'veryfast',
  '-pix_fmt',
  'yuv420p',
  '-crf',
  '20',
  '-movflags',
  '+faststart',
]
for (const [key, label] of Object.entries(clips)) {
  if (process.argv.length > 2 && !process.argv.slice(2).includes(key)) continue
  if (!existsSync(cwd + '/new' + key + '3-099.jpg')) throw Error(key)
  run(
    ...input('old' + key + 0),
    ...input('new' + key + 0),
    '-filter_complex',
    '[0:v][1:v]hstack,pad=1920:704:0:64:color=0x172433,' +
      title('原版    /    ' + label, 26) +
      ',' +
      title('统一骨架    /    ' + label + '      0.25×', 986, '0xffd28a') +
      ',drawbox=x=959:y=0:w=2:h=ih:c=0x778495:t=fill',
    ...enc,
    key + '.mp4',
  )
  run(
    ...[0, 1, 2, 3].flatMap((i) => input('new' + key + i)),
    '-filter_complex',
    '[0:v][1:v][2:v][3:v]xstack=inputs=4:layout=0_0|960_0|0_640|960_640,pad=1920:1344:0:64:color=0x172433,' +
      title('将弈    /    ' + label, 26) +
      ',' +
      title('侧面    ·    斜前方          /          正面    ·    背面', 1150, '0xffd28a'),
    ...enc,
    'quad' + key + '.mp4',
  )
}
for (const prefix of ['', 'quad']) {
  const name = prefix ? 'views' : 'compare'
  writeFileSync(
    cwd + '/' + name + '.txt',
    Object.keys(clips)
      .map((k) => 'file ' + prefix + k + '.mp4\n')
      .join(''),
  )
  if (!Object.keys(clips).every((k) => existsSync(cwd + '/' + prefix + k + '.mp4'))) continue
  run('-f', 'concat', '-i', name + '.txt', '-c', 'copy', '-movflags', '+faststart', name + '.mp4')
  if (prefix) run('-i', name + '.mp4', '-vf', 'setpts=PTS/4,fps=40', ...enc, 'normal.mp4')
}
