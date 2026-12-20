import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
process.chdir('.work/pike1')
const groups = {
  game: {
    '07': '07    收枪短刺',
    '08': '08    跨步直刺',
    '09': '09    高位送枪',
    10: '10    前排跪姿拒马',
    11: '11    前排迎击',
    12: '12    后排高位戒备',
    13: '13    后排越肩出枪',
  },
  lab: {
    short: '短握    /    07 贴身起手',
    offset: '错列    /    09 枪尾通道',
    tail: '受限    /    后排挡住枪尾',
    sideRoom: '对照    /    后排让开',
    ranks: '相向移动    /    08 改握',
    checked: '拒马    /    前排迎骑',
    depthRide: '仓促接敌    /    未稳阵',
    depthSet: '稳阵后出枪    /    后排高位',
    earlyWall: '近距迎骑    /    开窗已重叠',
    loose: '散兵    /    临时迎骑',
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
          ? '将弈    ·    实机回放      /      种子 ' +
              (['10', '11', '12'].includes(key) ? 23 : key === '13' ? 18 : 17) +
              '    ·    单兵近景'
          : '将弈    ·    判定实验场      /      ' +
              key +
              '    ·    ' +
              (['short', 'tail', 'sideRoom', 'offset', 'ranks'].includes(key) ? 'F' : 'G'),
        22,
        628,
        21,
        '0xd3e5e8',
      ),
      label(
        '0 A.D.  /  Wildfire Games    ·    CC BY-SA 3.0     /     长枪动作改编',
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
