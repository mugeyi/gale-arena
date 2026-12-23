import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DirectionalLight, Group, PerspectiveCamera } from 'three'
import { skinBatches } from './skin-batches.js'
import { prepareHorses } from './horse-runtime.js'
import { soldiers } from './art.js'
import { prepareCompany } from './company.js'
import { startBattle } from './sim.js'
import { stepView } from './view-motion.js'

const assets = ['v4/company', 'mixamo/company', 'riders/riders', 'arsenal/arsenal']
const people = await prepareCompany(
  ...assets.map((name) => new Uint8Array(readFileSync('human-motion/' + name + '.glb')).buffer),
)
const horses = await prepareHorses(
  ...['horse', 'field'].map((name) => new Uint8Array(readFileSync('horse-motion/' + name + '.glb')).buffer),
)
const camera = new PerspectiveCamera(45, 1.6, 0.02, 200)
function checkBatches(group) {
  const sun = new DirectionalLight()
  sun.updateMatrixWorld()
  const submit = skinBatches(group, sun)
  let prepared = false
  return () => {
    const expected = []
    group.traverseVisible(o => {
      if (o.isSkinnedMesh && !o.material.transparent && o.material.opacity === 1) expected.push(o)
    })
    submit({
      autoClear: true,
      render(scene, view) {
        if (scene !== group) {
          const probe = scene.children.find(o => o.isSkinnedMesh)
          assert(!prepared && view === camera && probe.name === 'Coat')
          assert(probe.material.transparent && probe.castShadow)
          prepared = true
          return
        }
        const seen = new Set()
        for (const batch of group.children) {
          if (!batch.visible || !batch.name.startsWith('Batch-')) continue
          const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' }
          batch.material.onBeforeCompile(shader)
          const { data, width } = shader.uniforms.poses.value.image
          const g = batch.geometry
          for (let i = 0; i < g.instanceCount; i++) {
            const row = g.attributes.poseRow.getX(i)
            const mesh = expected[row]
            assert(mesh && !mesh.visible && !seen.has(row))
            seen.add(row)
            assert(g.index === mesh.geometry.index)
            const start = row * width * 4 + 5 * 16
            const bones = mesh.skeleton.boneMatrices
            assert(bones.every((v, j) => v === data[start + j]), 'stale skin row ' + row)
          }
        }
        assert.equal(seen.size, expected.length)
      },
    }, camera)
    if (expected.some(mesh => mesh.name === 'Coat')) assert(prepared)
    assert(expected.every(mesh => mesh.visible))
  }
}
function renderer(fullTraversal = false) {
  const group = new Group()
  const draw = soldiers(group, horses, people)
  const check = !fullTraversal && checkBatches(group)
  return (battle, near) => {
    draw(battle, battle.tick, 0, camera, near)
    if (fullTraversal) group.updateMatrixWorld(true)
    else for (const child of group.children) {
      if (!child.userData.posedWorld) child.updateMatrixWorld()
    }
    if (check) check()
    return group
  }
}

// Match settings reuse the renderer. A fresh scene is the reference for
// both hand transforms and the actual instanced weapons after each switch.
const reuse = renderer()
reuse(startBattle(17), false)
const only = (k, n = 20) => Array.from({ length: 5 }, (_, i) => (i === k ? n : 0))
const cases = [
  [only(1)],
  [only(0)],
  [only(1)],
  [only(1, 8), only(1)],
  // Restart with the same role immediately after a release or weapon change.
  [only(2), only(2), 283],
  [only(2)],
  [only(3), only(3), 194],
  [only(3), only(3), 318],
  [only(3)],
  [only(4), only(4), 153],
  [only(4)],
  [only(2, 7), only(4, 23)],
  [only(4, 23), only(2, 7)],
  [only(3, 49), only(4, 49)],
  [only(4, 49), only(3, 49)],
  [only(2, 49), only(2, 49)],
  [only(0, 0), only(0, 0)],
  [],
]
function compare(actual, expected, label) {
  const visible = (group) => group.children.filter((o) => o.visible && /^(Soldier|Mount)-/.test(o.name))
  const roots = visible(actual)
  assert.equal(roots.length, visible(expected).length, label)
  const all = actual.children.filter((o) => /^(Soldier|Mount)-/.test(o.name))
  assert.equal(new Set(all.map((o) => o.name)).size, all.length, label + 'duplicate actors')
  for (const ref of visible(expected)) {
    const name = ref.name
    const root = actual.getObjectByName(name)
    assert(root?.visible, label + name)
    const horse = name.startsWith('Mount-')
    const mesh = horse ? 'Coat' : 'Uniform'
    assert(
      root.getObjectByName(mesh).geometry === ref.getObjectByName(mesh).geometry,
      label + name + ' ' + mesh,
    )
    // The pose pass must leave all skin transforms ready for rendering,
    // including toes and fingers deferred during the two-link solve.
    const current = root.getObjectByName(mesh).skeleton
    const reference = ref.getObjectByName(mesh).skeleton
    current.update()
    reference.update()
    assert(
      current.boneMatrices.every((v, i) => Math.abs(v - reference.boneMatrices[i]) < 1e-5),
      label + name + ' skin matrices',
    )
    const bones = horse ? ['Saddle', 'BitL', 'BitR'] :
      ['HandL', 'HandR', 'WeaponL', 'WeaponR', 'Pelvis', 'Finger13L', 'Finger43R', 'Thumb2L', 'Thumb2R']
    for (const bone of bones) {
      const m = root.getObjectByName(bone).matrixWorld.elements
      const target = ref.getObjectByName(bone).matrixWorld.elements
      assert(
        m.every((v, j) => Math.abs(v - target[j]) < 1e-5),
        label + name + ' ' + bone + ' ' + Math.max(...m.map((v, j) => Math.abs(v - target[j]))),
      )
    }
  }
  const parts = (group) => group.children.filter((o) => o.isInstancedMesh && o.count)
  assert.equal(parts(actual).length, parts(expected).length, label)
  for (const mesh of parts(expected)) {
    const found = actual.getObjectByName(mesh.name)
    assert.equal(found.count, mesh.count, label + mesh.name)
    const values = mesh.instanceMatrix.array.subarray(0, mesh.count * 16)
    assert(
      values.every((v, i) => Math.abs(v - found.instanceMatrix.array[i]) < 1e-5),
      label + mesh.name,
    )
  }
}
for (const [red, blue = red, event] of cases) {
  const b = startBattle(17, undefined, undefined, red, blue)
  const fresh = renderer(true)
  for (const tick of [0, 34, ...(event ? [event - 1, event, event + 1] : [])]) {
    while (!b.result && b.tick < tick) stepView(b)
    const u = b.units[Math.min(6, b.units.length - 1)]
    camera.position.set(u.x + 4, 3.6, u.z + 6.3)
    camera.lookAt(u.x, 1, u.z)
    const label = [red, blue, tick].join('/') + ' '
    compare(reuse(b, false), fresh(b, false), label + 'field ')
    for (let i = 0; i < 2; i++) reuse(b, false)
    compare(reuse(b, true), fresh(b, true), label + 'near ')
  }
  console.log('PASS', red ?? 'standard', blue ?? 'standard', event ?? '')
}
