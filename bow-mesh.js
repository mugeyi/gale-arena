import { weapon } from './weapons.js'
export const tipOfBow = (k) => (k === 2 ? [-0.168, 0.76] : [-0.135, 0.616])
// Handles are at the local origin. The same instanced prop is used in
// both carrying positions, and the end points also anchor the string.
export function bowMesh(s, k, detail) {
  weapon(s, k === 2 ? 'longbow' : 'shortbow', detail)
}

// Flex along Y about the fixed grip. Transform normals by the inverse
// transpose of the same bend so highlights follow the limbs during release.
export function bendBow(s, length, flex) {
  const span = length - 0.113
  for (let i = 0; i < s.p.length; i += 3) {
    const sign = Math.sign(s.p[i + 1])
    const r = Math.max(0, (Math.abs(s.p[i + 1]) - 0.113) / span)
    if (!r) continue
    s.p[i] -= 0.143 * flex * r * r
    s.p[i + 1] -= sign * 0.078 * flex * r ** 3
    const dx = -sign * 0.286 * flex * r / span
    const dy = 1 - 0.234 * flex * r * r / span
    s.n[i + 1] = (s.n[i + 1] - dx * s.n[i]) / dy
    const len = Math.hypot(s.n[i], s.n[i + 1], s.n[i + 2]) || 1
    for (let j = i; j < i + 3; j++) s.n[j] /= len
  }
}
export function greatBlade(s, detail) {
  weapon(s, 'longsword', detail)
}
export function swordHanger(s, k) {
  weapon(s, k === 2 ? 'longcase' : 'scabbard')
}
export function nocked(s) {
  weapon(s, 'arrow')
}
