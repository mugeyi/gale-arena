// Binary64 basic arithmetic only, canonical quadrant on both runtimes.
const pi = 3.141592653589793
function trig(x, even) {
  const sign = Math.sign(x)
  x = Math.abs(x)
  const k = Math.floor(x / pi + 0.5)
  const y = x - k * pi
  let a = even ? 1 : y,
    v = a
  for (let i = even ? 2 : 3; i <= 24; i += 2) {
    a *= (-y * y) / (i * (i - 1))
    v += a
  }
  return (k % 2 ? -v : v) * (even ? 1 : sign)
}
export function ground(x, z) {
  if (Math.abs(x) > 512 || Math.abs(z) > 512) throw Error('outside validated endpoint domain')
  return (
    0.52 * trig(0.15 * x, false) * trig(0.19 * z, false) +
    0.33 * trig(0.24 * x + 0.11 * z, true) +
    0.0012 * z * z +
    0.00036 * x * x
  )
}
