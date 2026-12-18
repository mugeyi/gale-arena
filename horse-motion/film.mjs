import { execFileSync } from 'node:child_process'
const cwd = '.work/horse-r2'
const shots = [
  ['old0', 'run0', '01   /   全身侧视', '原版  ·  两段腿链', '新版  ·  四拍奔跑'],
  ['old1', 'run1', '02   /   斜前方', '原版  ·  两段腿链', '新版  ·  四拍奔跑'],
  ['old3', 'transfer3', '03   /   同一组旧步态', '原绑定  ·  分件复现', '新绑定  ·  旧步态转移'],
  ['run2', 'run4', '04   /   新动作分解', '侧面  ·  支撑与腾空', '骨架  ·  脊柱与四肢'],
]
const run = (...args) =>
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { cwd, stdio: 'inherit' })
const text = (s, x, y, size, colour) =>
  `drawtext=fontfile='C\\:/Windows/Fonts/msyhbd.ttc':text='${s}':fontcolor=${colour}:fontsize=${size}:x=${x}:y=${y}`
const enc = [
  '-c:v',
  'libx264',
  '-crf',
  '16',
  '-pix_fmt',
  'yuv420p',
  '-preset',
  'fast',
  '-movflags',
  '+faststart',
]
const chains = shots.map(
  ([a, b, title, l, r], i) =>
    `[${i * 2}:v][${i * 2 + 1}:v]hstack,pad=1984:896:0:64:color=0x14212a,` +
    [
      'drawbox=x=991:y=64:w=2:h=772:c=0x708693:t=fill',
      text(l, 30, 15, 30, 'white'),
      text(r, 1022, 15, 30, '0xffcf83'),
      text(title, 30, 853, 24, 'white'),
      text('将弈     /     战马骨骼    02      ·      0.25×', 'w-tw-30', 853, 23, '0xc4d6df'),
      'drawbox=x=0:y=834:w=1984:h=3:c=0x52687a:t=fill',
      'drawbox=x=992:y=834:w=4:h=10:c=0xffce82:t=fill',
      text('|', '(w-5)*n/144', 831, 16, 'white'),
    ].join(',') +
    `[s${i}]`,
)
run(
  ...shots.flatMap((row) =>
    row.slice(0, 2).flatMap((id) => ['-framerate', '30', '-i', id + '-%03d.jpg']),
  ),
  '-filter_complex',
  chains.join(';') + ';[s0][s1][s2][s3]concat=n=4:v=1:a=0',
  ...enc,
  'comparison.mp4',
)
run('-framerate', '30', '-i', 'run0-%03d.jpg', ...enc, 'gallop.mp4')
run(
  '-framerate', '120', '-i', 'run0-%03d.jpg', '-vf',
  'trim=end_frame=144,loop=loop=3:size=144:start=0,setpts=N/(120*TB),fps=60',
  ...enc, 'normal.mp4',
)
run('-ss', '0.9', '-i', 'comparison.mp4', '-frames:v', '1', '-q:v', '2', 'comparison.jpg')
