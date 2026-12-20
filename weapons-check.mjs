import assert from 'node:assert/strict'
import { Sculpt, gear } from './art.js'
import { bendBow, bowMesh, tipOfBow, nocked, greatBlade } from './bow-mesh.js'
import { cavalryBlade } from './vesture.js'
import { offhandSocket } from './contact-pose.js'
import { weapon } from './weapons.js'
import meshes from './weapons-data.js'

function check(s) {
  assert(s.i.length > 0 && s.i.length % 3 === 0)
  assert(s.i.every((i) => Number.isInteger(i) && i >= 0 && i < s.p.length / 3))
  for (const a of [s.p, s.c, s.n]) assert(a.length === s.p.length && a.every(Number.isFinite))
}
function socket(s, x, y, z = 0, tolerance = 0.001) {
  let distance = Infinity
  for (let i = 0; i < s.p.length; i += 3)
    distance = Math.min(distance, Math.hypot(s.p[i] - x, s.p[i + 1] - y, s.p[i + 2] - z))
  assert(distance < tolerance, JSON.stringify({ x, y, z, distance }))
}
for (const key of Object.keys(meshes)) {
  const s = new Sculpt(true)
  weapon(s, key.slice(0, -1), key.endsWith('1'))
  check(s)
  if (/^(arming|command)[01]$/.test(key)) {
    socket(s, 0, Math.hypot(0.152, 0.933))
    for (const y of [0.206, 0.535, 0.755, 0.863]) {
      const row = []
      for (let i = 0; i < s.p.length; i += 3)
        if (Math.abs(s.p[i + 1] - y) < 0.00005) row.push(i)
      assert(row.length, key)
      const width = Math.max(...row.map((i) => s.p[i]))
      assert(width > 0.01 && width === -Math.min(...row.map((i) => s.p[i])), key)
      for (const i of row.filter((i) => Math.abs(s.p[i]) === width))
        assert(s.p[i + 2] === 0 && s.c[i] > 0.4, key + ' double bevel')
    }
  }
}
for (const fine of [false, true]) {
  for (const [k, x, y] of [
    [0, 0.152, 0.933],
    [1, 0, 2.361],
    [3, 0, 2.811],
    [5, 0.152, 0.933],
  ]) {
    const s = new Sculpt(true)
    gear(s, k, 1, fine)
    socket(s, x, y)
    if (k === 1) {
      for (const h of [0, offhandSocket]) {
        socket(s, 0, h - 0.103, 0, 0.029)
        socket(s, 0, h + 0.105, 0, 0.029)
      }
    }
  }
  for (const [k, r] of [
    [0, 0.435],
    [3, 0.287],
  ]) {
    const s = new Sculpt(true)
    gear(s, k, -1, fine)
    let radius = 0
    for (let i = 0; i < s.p.length; i += 3) radius = Math.max(radius, Math.hypot(s.p[i + 1], s.p[i + 2]))
    assert(Math.abs(radius - r) < 0.005)
  }
  for (const k of [2, 4]) {
    const [x, y] = tipOfBow(k)
    for (let step = -2; step <= 20; step++) {
      const s = new Sculpt(true)
      bowMesh(s, k, fine)
      const before = s.p.slice(),
        flex = step / 20
      bendBow(s, y, flex)
      check(s)
      for (let i = 0; i < s.p.length; i += 3)
        if (Math.abs(before[i + 1]) <= 0.113) {
          assert.equal(s.p[i], before[i])
          assert.equal(s.p[i + 1], before[i + 1])
        }
      for (const sign of [-1, 1]) socket(s, x - 0.143 * flex, sign * (y - 0.078 * flex), 0, 0.014)
    }
  }
}
for (const [make, x, y] of [
  [nocked, 0, 0],
  [greatBlade, 0, 1.04],
  [cavalryBlade, 0, 0.826],
]) {
  const s = new Sculpt(true)
  make(s, true)
  socket(s, x, y)
  if (make === nocked) socket(s, -0.689, 0, 0, 0.008)
}
console.log(
  'PASS',
  Object.keys(meshes).length,
  'meshes, straight double edges, shield radii, weapon tips, shaft grips, 92 bow states and arrow nock',
)
