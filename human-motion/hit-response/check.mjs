// Sample the live rig and instance matrices, never a forced take or a
// synthetic impact. All event offsets below are in 20 Hz simulation ticks.
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { Line3, Matrix4, Vector3 as V } from 'three'
import { open } from '../sword-shield/metrics.mjs'
import { points } from '../bow-release/points.mjs'
import { stage, sha, output, previous, current } from './stage.mjs'

const source = stage()
const oldRig = await open(previous),
  newRig = await open(current)
const cases = [
  // key, actor, event, mirrored actor, expected response, rules
  ['drawHit', 0, 13, 3, 'withdraw'],
  ['pinch', 0, 14, 3, 'withdraw', 'oldBreak'],
  ['pinch', 0, 14, 3, 'fire'],
  ['lastHit', 0, 15, 3, 'fire'],
  ['earlyHeavy', 3, 74, 0, 'stop'],
  ['lateHeavy', 3, 74, 0, 'counter'],
  ['bothHeavy', 3, 74, 0, 'counter'],
  ['softHit', 0, 7, 2, 'block', 'H'],
  ['softHit', 0, 8, 2, 'hit'],
  ['duel', 0, 8, 2, 'block'],
  ['front', 2, 8, 0, 'idle'],
  ['bow', 2, 21, 0, 'idle'],
  ['abort', 0, 11, 2, 'move'],
]
const eps = 0.00001,
  rate = 16
const times = new Set()
for (let n = -2 * rate; n <= 10 * rate; n++) times.add(n / rate)
for (let n = -1; n <= 9; n++) {
  times.add(n - eps)
  times.add(n + eps)
}
const offsets = [...times].sort((a, b) => a - b)
const mm = (a, b) => 1000 * new V(...a).distanceTo(new V(...b))
const max = (frames, key) => Math.max(0, ...frames.map((f) => f[key] ?? 0))
const issues = []
const rows = []
function record(rig, c) {
  const { id, w } = c
  const x = rig.setup(c)
  const { input, tape, report, notes } = x.trial
  const signature = sha(JSON.stringify([input, tape.events, report, notes]))
  const own = notes.filter((n) => n.id === id && n.tick >= w - 12 && n.tick <= w + 10)
  const events = tape.events.filter((e) => e[0] >= w - 1 && e[0] <= w + 10 && (e[2] === id || e[3] === id))
  function sample(d) {
    const t = w + d,
      f = x.at(t),
      { p, unit: u } = f
    const layer = (name) => p.layers.find((l) => l.name === name + '/upper')
    const take = p.layers.find((l) => /^Act_/.test(l.name))
    const data = {
      d,
      head: p.body.head.toArray(),
      r: p.hand.toArray(),
      l: p.left.toArray(),
      act: take?.name,
      phase: take?.phase,
      weight: take?.weight ?? 0,
      loose: layer('MixLoose')?.weight ?? 0,
      recoil: layer('Hit')?.weight ?? layer('MixHit')?.weight ?? 0,
      block: layer('MixBlock')?.weight ?? 0,
      total: p.layers.reduce((sum, l) => sum + l.weight, 0),
    }
    if (u.k === 2) {
      // Proxy for forearm folding through the chest. This measures two
      // skeleton axes, not the clearance between skinned triangles.
      const chest = new Line3(p.body.hip, p.body.head)
      const elbow = new V().setFromMatrixPosition(p.root.getObjectByName('ForearmR').matrixWorld)
      data.elbow = elbow.toArray()
      data.arm = Math.min(
        ...[0, 0.25, 0.5, 0.75, 1].map((alpha) => {
          const q = elbow.clone().lerp(p.hand, alpha)
          return 1000 * q.distanceTo(chest.closestPointToPoint(q, true, new V()))
        }),
      )
      const o = points(f, t),
        arrows = f.group.getObjectByName('looseArrow')
      data.flying = +(p.weapon?.kind === '飞箭')
      // At arrival the interpolated display keeps the last fraction of
      // flight after resolution has already removed it from the next tick.
      data.arrows = f.frame.arrows.filter((a) => a.id === id && a.start <= t && a.end > t).length
      data.count = arrows?.count ?? 0
      data.string = o?.string.toArray()
      data.level = o?.level
      // Each of these fixtures has a single visible arrow at most.
      if (data.count) {
        const mat = new Matrix4()
        arrows.getMatrixAt(0, mat)
        data.tail = new V(-0.689, 0, 0).applyMatrix4(mat).toArray()
        data.tip = new V().setFromMatrixPosition(mat).toArray()
        data.fingers = mm(data.tail, data.r)
        if (data.string) data.gap = mm(data.string, data.tail)
      }
    } else if (u.k === 1) {
      const { rear, spacing } = p.root.userData.pike,
        pike = p.weapon
      data.tip = pike.tip.toArray()
      data.butt = pike.base.toArray()
      data.rear = rear
      data.spacing = spacing
      data.rightError = mm(data.r, pike.grip.toArray())
      data.leftError = mm(data.l, new V(0, rear + spacing, 0).applyMatrix4(pike.mat).toArray())
    } else if (p.shield) {
      const center = new V(0.08, 0, 0).applyMatrix4(p.shield.mat)
      data.center = center.toArray()
      data.press = center.applyMatrix4(p.root.matrixWorld.clone().invert()).x
      data.tip = p.weapon?.tip.toArray()
    }
    return data
  }
  const frames = offsets.map(sample)
  const at = (d) => frames.find((f) => f.d === d)
  let seek = 0
  for (const d of [4 + eps, 0, 7, 1.5, 4, -0.5, 2]) {
    const replay = sample(d)
    for (const key of ['head', 'l', 'r', 'tip', 'tail', 'string', 'center', 'elbow']) {
      if (at(d)[key]) seek = Math.max(seek, mm(at(d)[key], replay[key]))
    }
  }
  x.dispose()
  const live = frames.filter((f) => f.d >= 0),
    contact = live.filter((f) => f.d <= 2)
  const jump = (key) =>
    Math.max(
      ...Array.from({ length: 11 }, (_, i) => {
        const a = at(i - 1 - eps),
          b = at(i - 1 + eps)
        return a[key] && b[key] ? mm(a[key], b[key]) : 0
      }),
    )
  const summary = {
    act: at(0).act,
    start: at(0).weight,
    atFour: at(4).weight,
    loose: max(live, 'loose'),
    peak: max(live, 'weight'),
    recoil: max(live, 'recoil'),
    block: max(live, 'block'),
    seek,
    handJump: Math.max(jump('r'), jump('l')),
    headJump: jump('head'),
    tipJump: jump('tip'),
    rightError: max(live, 'rightError'),
    leftError: max(live, 'leftError'),
    gap: max(contact, 'gap'),
    fingers: max(live, 'fingers'),
    arm:
      c.mode === 'withdraw'
        ? Math.min(...live.filter((f) => f.d >= 1 && f.d <= 3).map((f) => f.arm))
        : undefined,
    press: at(0).press != null ? (at(0).press - at(1.5).press) * 1000 : undefined,
    return: at(0).press != null ? (at(4).press - at(1.5).press) * 1000 : undefined,
  }
  return { signature, own, events, summary, frames }
}
for (const [key, actor, w, other, mode, variant = 'I'] of cases)
  for (const reverse of [false, true]) {
    const id = reverse ? other : actor,
      c = { key, id, w, variant, reverse, mode }
    const old = record(oldRig, c),
      now = record(newRig, c)
    rows.push({ c, old, now })
    const { events, own, summary: s, frames } = now
    const live = frames.filter((f) => f.d >= 0)
    const at = (d) => live.find((f) => f.d === d)
    const test = (ok, msg) => {
      if (!ok) issues.push([key, variant, id, msg])
    }
    test(old.signature === now.signature, 'changed simulation, input or notes')
    test(
      frames.every((f) => Math.abs(f.total - 1) < 0.0001),
      'upper weight',
    )
    test(s.seek < 0.1, 'seek ' + s.seek)
    test(mode === 'move' || events.some((e) => e[0] === w && e[3] === id && e[4] > 0), 'missing impact')
    if (mode !== 'move') test(s.handJump < 0.2 && s.headJump < 0.2, 'discontinuity ' + s.handJump)
    if (mode === 'withdraw' || mode === 'stop') {
      test(
        own.some((n) => n.code === 'break' && n.tick === w),
        'no break',
      )
      test(
        live.every((f, i) => !i || f.weight <= live[i - 1].weight + 0.00001),
        'rising take',
      )
      test(
        live.every((f) => !f.weight || Math.abs(f.phase - at(0).phase) < 0.00001),
        'advancing take',
      )
      test(s.atFour === 0 && s.recoil > 0.2 && at(10).recoil === 0, 'layer fade')
      if (mode === 'withdraw') {
        test(s.loose === 0, 'aborted release layer')
        test(
          !events.some((e) => e[1] === 'fire' && e[2] === id) &&
            live.every((f) => !f.arrows && !f.flying && f.count <= 1),
          'false shot',
        )
        test(
          live.every((f) => f.d > 2 || (f.count === 1 && f.gap < 0.1)),
          'nock drift',
        )
        test(s.fingers < 0.1 && at(2).level === 0 && at(4).count === 0, 'held arrow')
        test(s.arm > 200, 'folded forearm')
        test(
          live.every((f, i) => !i || f.d > 4 || !f.tip || mm(live[i - 1].tip, f.tip) < 120),
          'arrow sweep',
        )
      } else {
        test(s.tipJump < 0.2 && old.summary.tipJump > 200, 'spear discontinuity')
        test(!events.some((e) => e[1] === 'strike' && e[2] === id), 'false counter')
      }
    } else if (mode === 'fire') {
      const fire = events.filter((e) => e[1] === 'fire' && e[2] === id)
      test(
        fire.length === 1 && fire[0][0] === 15 && own.filter((n) => n.code === 'release').length === 1,
        'release count',
      )
      test(
        frames.every((f, i) => f.count <= 1 && f.arrows === f.flying && f.flying === old.frames[i].flying),
        'visible duplicate',
      )
      test(
        frames.every(
          (f, i) => w + f.d < 14 || w + f.d > 16 || (f.count === 1 && mm(f.tip, old.frames[i].tip) < 0.1),
        ),
        'first step',
      )
      test(
        frames.every((f) => w + f.d < 15 || w + f.d > 15.625 || f.gap < 0.1),
        'nock through stroke',
      )
      test(s.recoil > 0.1 && at(10).recoil === 0, 'release recovery')
    } else if (mode === 'counter' || mode === 'hit') {
      test(
        events.some(
          (e) =>
            e[1] === 'strike' &&
            e[2] === id &&
            e[0] === (key === 'lateHeavy' ? 76 : key === 'bothHeavy' ? 74 : 11),
        ),
        'counter',
      )
      test(s.recoil > 0.05 && at(10).recoil === 0, 'reaction')
      if (mode === 'counter') {
        const strike = key === 'lateHeavy' ? 2 : 0
        test(mm(at(strike).tip, old.frames.find((f) => f.d === strike).tip) < 5, 'locked point shift')
      }
    } else if (mode === 'block' || mode === 'idle') {
      test(
        events.some((e) => e[1].includes('block') && e[3] === id),
        'block',
      )
      test(s.block > 0.12 && at(10).block === 0, 'block layer')
      if (mode === 'block') test(s.press > 30 && s.return > 35, 'shield pressure')
    } else if (mode === 'move')
      test(JSON.stringify(old.frames) === JSON.stringify(now.frames), 'movement cancel changed')
    if (mode === 'counter' || mode === 'stop')
      test(Math.max(s.rightError, s.leftError) < 0.1, 'shaft sockets')
    console.log(
      key,
      variant,
      id,
      ...[
        s.start,
        s.atFour,
        s.recoil,
        s.block,
        s.press,
        s.return,
        s.handJump,
        s.tipJump,
        s.leftError,
        s.seek,
      ].map((x) => x?.toFixed(3) ?? '-'),
    )
  }
writeFileSync(
  join(output, 'tracks.json'),
  JSON.stringify({
    node: process.version,
    engine: source.engine,
    game: source.game,
    previous: source.previous,
    build: source.build,
    rate,
    eps,
    rows,
    issues,
  }),
)
assert.deepEqual(issues, [])
console.log('PASS', rows.length, 'pairs', offsets.length, 'samples per side', output)
