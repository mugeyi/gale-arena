// The scene markers come from the playable simulation, with no scripted poses.
import { lanceRules as currentRules } from './cavalry.js'
import { clips, duel } from './pose-scenes.js'
import { init, step } from './sim.js'
const rideClips = [
  {
    name: 'charge',
    k: 3,
    title: '枪骑兵 · 起跑放平',
    start: 42,
    target: 2,
    marker: 'charge',
    from: 0,
    after: 14,
  },
  { name: 'wheel', k: 3, title: '枪骑兵 · 转向再加速', tick: 71, from: 19, after: 54, tag: '转向' },
  {
    name: 'horse',
    k: 3,
    title: '枪骑兵 · 持盾接敌',
    start: 25,
    marker: 'charge-block',
    from: 22,
    after: 15,
  },
  { name: 'halt', k: 3, title: '枪骑兵 · 受阻换剑', start: 25, marker: 'cut-block', from: 54, after: 16 },
  {
    name: 'return',
    k: 3,
    title: '枪骑兵 · 脱离回枪',
    start: 20,
    target: 2,
    marker: 'lance-ready',
    from: 98,
    after: 12,
    tag: '回枪',
  },
]
export function practice(c) {
  if (c.name !== 'wheel') return duel(c, currentRules)
  const turn = {
    name: '转向',
    rules: [
      { group: 'lance', mode: 'move', at: [48, 0], until: 3.5 },
      { group: 'lance', mode: 'move', at: [-18, -42] },
    ],
  }
  const wait = { name: '等待', rules: [{ group: 'bow', mode: 'attack' }] }
  const b = init(
    53,
    turn,
    wait,
    [0, 0, 0, 1, 0],
    [0, 0, 0, 0, 0],
    false,
    false,
    true,
    true,
    false,
    currentRules,
  )
  Object.assign(b.units[0], { x: -38, z: 0 })
  return b
}
for (const c of rideClips) {
  const b = practice(c)
  const cue = c.name === 'halt' ? 'draw-sword' : c.name === 'return' ? 'draw-lance' : null
  c.cueLabel = cue === 'draw-sword' ? '换剑' : cue === 'draw-lance' ? '收剑' : '持平'
  while (!b.result && b.tick < 260 && (!c.tick || !c.cueTick)) {
    step(b)
    const event = (kind) => b.events.some((e) => e[0] === b.tick && e[2] === 0 && e[1] === kind)
    if (c.marker && event(c.marker)) c.tick = b.tick
    if (
      !c.cueTick &&
      b.tick >= c.from &&
      (cue ? event(cue) : b.units[0].level === 11 && (c.name !== 'wheel' || b.tick > c.tick + 2))
    )
      c.cueTick = b.tick
  }
  if (!c.tick || !c.cueTick || c.cueTick > c.tick + c.after) throw Error('演示事件缺失 · ' + c.name)
  c.cueFrame = (c.cueTick - c.from) * 6
  c.before = (c.tick - c.from) * 6
  c.length = c.before + c.after * 6
}
export const chapters = [...clips.filter((c) => c.id === undefined && c.k !== 3), ...rideClips]
