import { execFileSync } from 'node:child_process'
const cwd = '.work/human-r1'
const shots = [
  ['old0', 'cut0', '01   /   刀侧全身', '原动作  ·  第二次交锋', '新动作  ·  踏步斜劈'],
  ['old1', 'cut1', '02   /   斜前方', '原动作  ·  第二次交锋', '新动作  ·  踏步斜劈'],
  ['old3', 'transfer3', '03   /   同一组旧动作', '原绑定  ·  分件复现', '新绑定  ·  旧动作转移'],
  ['cut2', 'cut4', '04   /   新动作分解', '侧面  ·  足部支撑', '骨架  ·  脊柱与四肢'],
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
    `[${i * 2}:v][${i * 2 + 1}:v]hstack,pad=1760:960:0:64:color=0x14212a,` +
    [
      'drawbox=x=879:y=64:w=2:h=840:c=0x708693:t=fill',
      text(l, 30, 15, 30, 'white'),
      text(r, 910, 15, 30, '0xffcf83'),
      text(title, 30, 917, 24, 'white'),
      text('将弈     /     人体骨骼    01      ·      0.25×', 'w-tw-30', 917, 23, '0xc4d6df'),
      'drawbox=x=0:y=902:w=1760:h=3:c=0x52687a:t=fill',
      'drawbox=x=660:y=902:w=4:h=10:c=0xffce82:t=fill',
      text('|', '(w-5)*n/144', 899, 16, 'white'),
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
run('-framerate', '30', '-i', 'cut0-%03d.jpg', ...enc, 'slash.mp4')
run('-ss', '1.1', '-i', 'comparison.mp4', '-frames:v', '1', '-q:v', '2', 'comparison.jpg')
