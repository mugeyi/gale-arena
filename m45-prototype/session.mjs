// Shared between Node and the one browser verification. No ambient map selection.
export async function kernel(row) {
  return row.base ? import('../sim.js') : import('../.work/m45/' + row.map + '/sim.js')
}
export function begin(sim, row, fingerprint) {
  const { map, slopes, cover, plans, counts, seed, positions } = row
  const identity = { map, slopes, cover, fingerprint, key: row.key }
  const b = row.base
    ? sim.init(seed, ...plans, ...counts, false, false, true, true, slopes)
    : sim.openTrial(identity, seed, ...plans, ...counts)
  if (positions)
    for (const u of b.units) {
      const p = positions[u.team][u.idx]
      u.x = p[0]
      u.z = p[1]
      u.a =
        row.name === 'volley'
          ? (-172.875 * Math.PI) / 180
          : row.name === 'window' && u.team === 0 && u.k !== 5 && u.x > 0
            ? Math.PI
            : 0
    }
  return b
}
export function state(b) {
  const { events, decisions, plans, ...dynamic } = b
  return dynamic
}
export function plain(b) {
  const { terrainExperiment, arrows, ...s } = state(b)
  return { ...s, arrows: arrows.map(({ cover, ...a }) => a) }
}
