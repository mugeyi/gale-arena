// The same observer runs in Node and in the film. Force a diagnostic clip
// on a copy of the cursor state only. Never write back to the replay.
export async function rig(load, read, game = false) {
  const T = await import('three')
  const { actors, observe } = await load('combat-lab/actors.js')
  const { rigFiles } = await load('combat-lab/files.mjs')
  const { prepareCompany } = await load('company.js')
  const { prepareHorses } = await load('horse-runtime.js')
  const { build, cursor } = await load('combat-lab/timeline.js')
  const { seekView } = await load('view-motion.js')
  const { cases } = await load('combat-lab/cases.js')
  const { trials, mirror } = game ? {} : await load('combat-lab/trial/cases.js')
  const { run } = game ? {} : await load('combat-lab/trial/run.js')
  const bytes = await Promise.all(rigFiles.map(read))
  const company = await prepareCompany(...bytes.slice(0, 4)),
    horses = await prepareHorses(...bytes.slice(4))
  function setup(c) {
    const { key, id, clip, reverse } = c
    const input = structuredClone(c.input ?? (game ? cases[key] : trials[key].input))
    if (c.ticks) input.ticks = c.ticks
    const test = reverse ? mirror(input) : input
    const trial = game ? build(test) : run(test, c.variant ?? 'I')
    const sample = cursor(trial),
      pool = actors(horses, company)
    const camera = new T.PerspectiveCamera(34, 1.3, 0.04, 80)
    function at(t, eye = camera) {
      let b = sample(t)
      if (clip) {
        // Rebuild an independent cursor including the WeakMap motion history.
        // Cloning just the public fields made the shoulders jump each tick.
        b = seekView(trial.tape, b.tick)
        const u = b.units[id]
        if (u.stroke) u.stroke = { ...u.stroke, clip }
      }
      const unit = b.units[id]
      if (eye === camera) {
        camera.position.set(unit.x, 2, unit.z + 3)
        camera.lookAt(unit.x, 1, unit.z)
        camera.updateMatrixWorld()
      }
      const frame = pool.draw(trial, b, t, true, eye)
      const pick = (i) => observe(pool.group, frame, t, i)
      const p = pick(id)
      const matrix = (name, hand) => {
        const mesh = pool.group.getObjectByName(name)
        const m = new T.Matrix4(),
          v = new T.Vector3()
        for (let j = 0; j < (mesh?.count ?? 0); j++) {
          mesh.getMatrixAt(j, m)
          if (v.setFromMatrixPosition(m).distanceTo(hand) < 0.001) return m
        }
      }
      return { p, pick, b, frame, unit, blade: matrix('gear' + unit.k + '1', p.hand), group: pool.group }
    }
    return { at, trial, dispose: pool.dispose }
  }
  return { setup }
}
