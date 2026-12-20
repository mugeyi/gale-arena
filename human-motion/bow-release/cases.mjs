// All takes are real releases in unchanged trials. Camera offsets are
// metres from the interpolated ground point, in the sight frame at W.
export function shots(trials) {
  const foot = { key: 'bowMove', id: 0, w: 26, az: 0.2, el: 0.06 }
  const left = { key: 'rideLeft', id: 0, w: 13, az: 0.12, el: 0.07 }
  const right = { key: 'rideRight', id: 1, w: 13, az: 0.22, el: 0.12 }
  const mounted = { from: 1, to: 19, speed: 0.2, x: 0.22, y: 1.52, width: 4.1 }
  const detail = { speed: 0.03, close: true, width: 1.57, x: 0.52 }
  return [
    {
      ...foot,
      from: 2,
      to: 32,
      x: 0.38,
      y: 1.12,
      width: 3.05,
      speed: 0.25,
      title: '步弓跑停',
      what: '18 式  ·  跑动、站定与放箭',
    },
    {
      ...foot,
      ...detail,
      from: 25.2,
      to: 27.2,
      y: 1.38,
      az: 0.06,
      el: 0.1,
      title: '步弓跑停',
      what: '18 式  ·  松指与弦的前送',
    },
    {
      ...foot,
      ...detail,
      key: 'bowMove2',
      id: 1,
      from: 25.2,
      to: 27.2,
      y: 1.38,
      width: 1.32,
      x: 0.37,
      az: 0.34,
      el: 0.58,
      title: '步弓跑停',
      what: '19 式  ·  斜上方看箭尾',
    },
    { ...left, ...mounted, title: '骑射左侧', what: '25 式  ·  转身开弓' },
    {
      ...left,
      ...detail,
      from: 12.2,
      to: 14.2,
      y: 2.17,
      width: 1.5,
      title: '骑射左侧',
      what: '25 式  ·  鞍座起伏中的弦与箭',
    },
    { ...right, ...mounted, title: '骑射右侧', what: '26 式  ·  反向转身' },
    {
      ...right,
      ...detail,
      from: 12.2,
      to: 14.2,
      y: 2.09,
      width: 1.6,
      az: 0.35,
      el: 0.4,
      title: '骑射右侧',
      what: '26 式  ·  马背上的横向偏移',
    },
    {
      ...left,
      ...detail,
      game: true,
      key: 'rideRear',
      input: trials.rideRear.input,
      from: 11.4,
      to: 14.6,
      y: 2.06,
      width: 2.57,
      x: 0.32,
      az: 0.52,
      el: 0.67,
      title: '骑射后方',
      what: '25 式  ·  转过正后方时保持同侧开弓',
    },
  ]
}
