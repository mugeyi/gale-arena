import { execFileSync } from 'node:child_process'
const cwd = '.work/horse-v3'
const run = (...args) =>
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args], { cwd, stdio: 'inherit' })
const title = (text, x, y, size = 25, c = 'white') =>
  "drawtext=fontfile='C\\:/Windows/Fonts/msyhbd.ttc':text='" +
  text +
  "':fontcolor=" +
  c +
  ':fontsize=' +
  size +
  ':x=' +
  x +
  ':y=' +
  y
const out = [
  '-c:v',
  'libx264',
  '-preset',
  'fast',
  '-pix_fmt',
  'yuv420p',
  '-crf',
  '16',
  '-movflags',
  '+faststart',
]
const input = (name, fps = 30) => ['-framerate', String(fps), '-i', name + '%03d.jpg']
const row = (left, right, label1, label2, width, height, save, rate = 30) =>
  run(
    ...input(left, rate),
    ...input(right, rate),
    '-filter_complex',
    '[0:v][1:v]hstack,pad=' +
      width * 2 +
      ':' +
      (height + 64) +
      ':0:64:color=0x172433,' +
      title(label1, 28, 15, 27) +
      ',' +
      title(label2, width + 28, 15, 27, '0xffd28a') +
      ',drawbox=x=' +
      (width - 1) +
      ':y=0:w=2:h=ih:c=0x778495:t=fill,fps=30',
    ...out,
    save,
  )
row(
  'old',
  'ride',
  '将弈  /  原版骑兵     0.33×',
  '连续蒙皮  /  新版骑兵     0.33×',
  960,
  640,
  'riders.mp4',
)
row(
  'before0-',
  'Gallop0-',
  '原战马 V2    /    旧动作复现',
  '连续蒙皮    /    疾驰     0.25×',
  992,
  772,
  'side.mp4',
  25,
)
run('-ss', '0.3333', '-i', 'side.mp4', '-frames:v', '1', '-q:v', '2', 'comparison.jpg')
run(
  '-ss',
  '0.50',
  '-i',
  'riders.mp4',
  '-frames:v',
  '1',
  '-q:v',
  '2',
  '-vf',
  'scale=1280:-2',
  'battle.jpg',
)
run(
  ...input('ride', 90),
  ...input('archer'),
  ...input('group'),
  '-filter_complex',
  '[0:v]fps=30[a];[a][1:v][2:v]concat=n=3:v=1:a=0',
  ...out,
  'battle.mp4',
)
const all = ['Idle', 'Walk', 'Trot', 'Canter', 'Gallop']
const labels = ['站立', '常步', '快步', '跑步', '疾驰']
const files = [],
  mix = [],
  clips = []
for (const [i, name] of all.entries()) {
  const n = files.length
  files.push(...[0, 1, 5, 6, 4].map((v) => name + v + '-'))
  const top = title('将弈     /     ' + labels[i] + '    ' + name, 24, 14, 26, '0xffd28a')
  mix.push(
    '[' +
      n +
      ':v][' +
      (n + 1) +
      ':v]hstack,scale=1488:578,pad=1488:640:0:62:color=0x172433,' +
      top +
      ',' +
      title('侧面   /   斜前方', 'w-tw-24', 16) +
      '[a' +
      i +
      ']',
  )
  mix.push(
    '[' +
      (n + 2) +
      ':v][' +
      (n + 3) +
      ':v][' +
      (n + 4) +
      ':v]hstack=inputs=3,scale=1488:386,pad=1488:448:0:62:color=0x172433,' +
      title('正面', 24, 14) +
      ',' +
      title('背面', 520, 14) +
      ',' +
      title('骨架与支撑蹄', 1016, 14) +
      '[b' +
      i +
      ']',
  )
  mix.push('[a' + i + '][b' + i + ']vstack,setsar=1[c' + i + ']')
  clips.push('[c' + i + ']')
}
run(
  ...files.flatMap((f) => input(f, 15)),
  '-filter_complex',
  mix.join(';') + ';' + clips.join('') + 'concat=n=5:v=1:a=0,fps=30',
  ...out,
  'study.mp4',
)
const fast = [18, 60, 84, 96, 100]
const repeats = [1, 3, 4, 5, 5]
run(
  ...all.flatMap((n, i) => ['-stream_loop', String(repeats[i] - 1), ...input(n + '0-', fast[i])]),
  '-filter_complex',
  all
    .map(
      (n, i) =>
        '[' +
        i +
        ':v]fps=30,pad=992:830:0:58:color=0x172433,' +
        title(labels[i] + '    ' + n, 22, 12, 25, '0xffd28a') +
        '[g' +
        i +
        ']',
    )
    .join(';') + ';[g0][g1][g2][g3][g4]concat=n=5:v=1:a=0',
  ...out,
  'gaits.mp4',
)
