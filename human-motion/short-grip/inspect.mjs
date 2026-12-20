import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import * as T from 'three'
import { raw } from './stage.mjs'
const V = T.Vector3
export const samples = JSON.parse(readFileSync(raw)).samples.filter(
  (s) => s.v === 'I' && ['short', 'long'].includes(s.mode),
)
export async function open(dir) {
  const load = (f) => import(pathToFileURL(resolve(dir, f)))
  const game = dir === '.'
  if (!game) await load('combat-lab/hook.mjs')
  const { actors, observe } = await load('combat-lab/actors.js')
  const { rigFiles } = await load('combat-lab/files.mjs')
  const { prepareCompany } = await load('company.js')
  const { prepareHorses } = await load('horse-runtime.js')
  const { build, cursor } = await load('combat-lab/timeline.js')
  const { cases } = await load('combat-lab/cases.js')
  const { trials } = game ? {} : await load('combat-lab/trial/cases.js')
  const { run } = game ? {} : await load('combat-lab/trial/run.js')
  const bytes = rigFiles.map((f) => new Uint8Array(readFileSync(join(dir, f))).buffer)
  const company = await prepareCompany(...bytes.slice(0, 4)),
    horses = await prepareHorses(...bytes.slice(4))
  function setup(key, id, variant = 'I') {
    const input = typeof key === 'string' ? (game ? cases[key] : trials[key].input) : key
    const trial = game ? build({ ...input, ticks: 24 }) : run(input, variant),
      pool = actors(horses, company),
      sample = cursor(trial)
    const camera = new T.PerspectiveCamera(34, 1.3, 0.04, 80)
    return {
      trial,
      dispose: pool.dispose,
      frame(t, distant = false) {
        const b = sample(t),
          u = b.units[id]
        camera.position.set(u.x, 2, u.z + (distant ? 21 : 3))
        camera.lookAt(u.x, 1, u.z)
        const frame = pool.draw(trial, b, t, true, camera)
        const p = observe(pool.group, frame, t, id),
          root = p.root
        const point = (n) => new V().setFromMatrixPosition(root.getObjectByName(n).matrixWorld)
        return { u, b, p, root, point, other: (id) => observe(pool.group, frame, t, id) }
      },
    }
  }
  return { setup, company }
}
