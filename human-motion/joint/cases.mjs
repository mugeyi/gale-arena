import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { archive } from './stage.mjs'
export const previousRows = '.experiments/joint-witness-1797701970794'
export function shots(trials, updated) {
  const records = JSON.parse(readFileSync(join(archive, 'cases.json'))).motion
  const { rows } = JSON.parse(readFileSync(join(previousRows, 'witness.json')))
  const shots = []
  function shot(
    key,
    id,
    title,
    subtitle,
    part,
    az = 0,
    el = 0.22,
    width = 3,
    x = 0.84,
    y = 1.18,
    find = (r) => true,
    pre = 4,
    post = 4.5,
  ) {
    const index = rows.findIndex((r) => r.key === key && r.id === id && find(r))
    const r = rows[index],
      q = updated?.[index]
    const input = records.find((v) => 'slot' + v.slot + '_' + v.flip === key)?.input ?? trials[key].input
    const label =
      r.code === 'overlap'
        ? '开窗重叠 · 未扣血'
        : r.code === 'wall'
          ? '拒马首触'
          : r.code === 'shield'
            ? '接盾'
            : '判定首触'
    shots.push({
      key,
      id,
      input,
      variant: 'J',
      w: r.t,
      zone: r.zone,
      hit: r.hit,
      ref: r.predicted,
      label,
      title,
      subtitle,
      part,
      az,
      el,
      width,
      x,
      y,
      pre,
      post,
      speed: 0.15,
      gap: [r.separationMM, q?.separationMM],
      error: [r.tipMM, q?.tipMM],
    })
  }
  shot('slot2_0', 2, '直剑 03', '横切  /  对长枪', '剑尖', -0.18, 0.32, 3.35)
  shot('slot4_0', 4, '直剑 05', '转腕  /  对长枪', '剑尖', 0.18, 0.23, 3.28)
  shot('slot3_0', 3, '直剑 04', '入刃  /  对长枪', '剑尖', 0.24, 0.4, 3.28)
  shot('slot5_0', 5, '盾击 06', '前送  /  回弹', '盾心', 2.98, 0.24, 2.9, 0.72)
  shot('swordHorse', 0, '直剑对骑', '提前触及马身', '剑尖', -0.18, 0.25, 4.44, 1.18, 1.33)
  shot('swordDown', 0, '直剑对落马者', '小盾接刃', '剑尖', 0.17, 0.32, 3.22, 0.8)
  shot('pairWall', 2, '双人拒马', '枪阵  /  马颈', '枪尖', 0.02, 0.28, 5.72, 1.09, 1.28, undefined, 5, 4.5)
  shot('footLancer', 0, '落马骑枪', '双手缩握  /  步刺', '枪尖', -0.08, 0.21, 4.66, 0.72, 1.18)
  shot('changeLance', 0, '换装失马', '近身收枪', '枪尖', 0.05, 0.41, 5.16, 0.18, 1.2, undefined, 3.7, 4)
  shot('footSidearm', 0, '落马佩剑', '枪骑  /  步战', '剑尖', 0.12, 0.31, 3.04, 0.71)
  shot('loseBow', 0, '落马佩剑', '弓骑  /  拔剑后', '剑尖', 0.64, 0.51, 3.69, 0.78)
  shot('switchRider', 0, '骑剑错身', '换装后第二击', '剑尖', 0.4, 0.43, 4.31, 0.82, 1.45, (r) => r.t > 100)
  return shots
}
