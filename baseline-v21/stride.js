const tau = 2 * Math.PI
const unit = (x) => Math.min(1, Math.max(0, x))
// Distance-driven stance. Front legs reach ahead, hind legs gather under the pelvis.
export function hoofPath(phase, side, end, power, gallop, walk = 0) {
  const cycle =
    (((phase / tau +
      (side === 1 ? 0 : 0.5 - 0.355 * gallop) +
      (end === 1 ? 0 : 0.5 - 0.18 * gallop - 0.25 * walk)) %
      1) +
      1) %
    1
  const stance = 0.43 - 0.15 * gallop + 0.12 * walk
  const swing = unit((cycle - stance) / (1 - stance))
  const stride = (stance * Math.PI) / 1.94
  const back = cycle <= stance ? 1 - (2 * cycle) / stance : -Math.cos(Math.PI * swing)
  const lift = Math.sin(Math.PI * swing) * power
  return {
    x: stride * back * power * 0.92 + 0.035 * end,
    lift: lift * (end === 1 ? 0.19 + 0.15 * gallop : 0.165 + 0.075 * gallop),
    swing,
    contact: cycle <= stance,
  }
}
// Split the target distance into two links, with opposite bend on the hind legs.
export function solveLeg(dx, dy, end) {
  const a = 0.626,
    b = 0.613
  const distance = Math.hypot(dx, dy)
  const scale = Math.max(1, distance / (a + b))
  const bend =
    Math.acos(
      Math.min(1, Math.max(-1, ((distance * distance) / (scale * scale) - a * a - b * b) / (2 * a * b))),
    ) * end
  const upper = Math.atan2(dx, dy) + Math.atan2(b * Math.sin(bend), a + b * Math.cos(bend))
  return { upper, lower: upper - bend, scale }
}
export function carry(gap, riding, action, braced) {
  const free = unit((gap - 2.9) / (riding ? 4 : 2.4))
  return free * free * (3 - 2 * free) * (1 - action) * (braced ? 0 : 1)
}
