import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
process.chdir('.work/round2')
const groups = {
  game: {
    18: '18 步射',
    19: '19 步射',
    25: '25 骑射',
    26: '26 骑射',
    '01': '01 正刃斜斩',
    '02': '02 上劈',
    '03': '03 反向回斩',
    '04': '04 直刺',
    '05': '05 横斩',
    '06': '06 盾击',
  },
  lab: {
    front: '正面接盾',
    shieldTip: '盾缘接触',
    trading: '交换攻击',
    return: '第二次交锋',
    ranks: '队列接触',
    twoSides: '两侧夹击',
    bow: '步射',
    screen: '遮挡射击',
    bowMove2: '移动射击',
    rideLeft: '左侧骑射',
    rideRight: '右侧骑射',
    rideRear: '后方取消',
    battle: '骑射交战',
  },
}
const run = (...args) =>
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' })
const label = (s, x, y, size, color = 'white') =>
  "drawtext=fontfile='C\\:/Windows/Fonts/msyhbd.ttc':text='" +
  s +
  "':fontsize=" +
  size +
  ':x=' +
  x +
  ':y=' +
  y +
  ':fontcolor=' +
  color
for (const type of process.argv.slice(2)) {
  const list = []
  for (const [key, title] of Object.entries(groups[type]).sort((a, b) =>
    type === 'game' ? +a[0] - b[0] : 0,
  )) {
    const rows = JSON.parse(fs.readFileSync('new/' + key + '.json')).filter((r) => Number.isInteger(r.t * 4))
    const f = [
      '[0:v][1:v]hstack=inputs=2,pad=1600:672:0:72:color=0x101e28',
      'drawbox=x=798:y=72:w=4:h=540:c=0x182632:t=fill',
      label('原版     /     ' + title, 23, 18, 27),
      label('重构     /     ' + title, 824, 18, 27, '0xffd995'),
      label(
        type === 'game'
          ? '将弈    ·    实机回放      /      种子 ' + 17 + '    ·    单兵近景'
          : '将弈    ·    判定实验场      /      ' +
              key +
              '    ·    ' +
              (['front', 'shieldTip', 'trading', 'return', 'ranks', 'twoSides'].includes(key) ? 'F' : 'G'),
        22,
        628,
        21,
        '0xd3e5e8',
      ),
      label(
        '0 A.D.  /  Wildfire Games    ·    CC BY-SA 3.0     /     剑盾与弓术改编',
        638,
        629,
        19,
        '0xaac1ca',
      ),
      label('0.25 ×', 1478, 625, 25, '0xffd995'),
    ].join(',')
    const input = ['old', 'new'].flatMap((d) => ['-framerate', '20', '-i', d + '/' + key + '-%03d.jpg'])
    run(
      ...input,
      '-filter_complex',
      f,
      '-frames:v',
      String(rows.length),
      '-pix_fmt',
      'yuv420p',
      '-preset',
      'veryfast',
      '-crf',
      '16',
      '-c:v',
      'libx264',
      'take-' + key + '.mp4',
    )
    list.push('file take-' + key + '.mp4')
    console.log(key, rows.length)
  }
  fs.writeFileSync(type + '.txt', list.join('\n'))
  run(
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    type + '.txt',
    '-c',
    'copy',
    '-movflags',
    '+faststart',
    type + '.mp4',
  )
}
