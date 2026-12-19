export const shots = []
for (const [move, speed, start, length, title] of [
  ['Walk', 1.35, 12, 68, '行走'],
  ['Run', 2.12, 12, 44, '奔跑'],
  ['Cut', 0, 230, 58, '挥刀'],
]) {
  for (const [view, yaw, label] of [
    ['side', 0, '侧面'],
    ['front', -Math.PI / 2, '正面'],
    ['angle', -Math.PI / 4, '斜前'],
  ]) {
    for (const track of [false, true]) {
      shots.push({
        name: move + view + Number(track),
        move,
        speed,
        start,
        yaw,
        track,
        frames: track && speed ? length * 2 : length,
        label: title + ' / ' + label + (track ? '跟随' : '固定'),
      })
    }
  }
}
