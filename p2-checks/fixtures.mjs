// Decision-only probes. Force the same observations after a temporary reassignment.
export function diversion(decide, x, persistent) {
  const rules = [
    {
      group: 'guard',
      mode: 'move',
      at: [9, 0],
      until: 0.5,
      quota: 2,
      priority: 'me.x',
      ...(persistent ? { assign: 'wing' } : {}),
    },
    { group: 'guard', mode: 'hold', at: [-3, 0], after: 0.5, until: 1 },
    {
      group: 'guard',
      mode: 'move',
      at: [9, 0],
      after: 1,
      ...(persistent ? { member: 'wing' } : { quota: 2, priority: 'me.x' }),
    },
    { group: '*', mode: 'attack' },
  ]
  const own = [...x, -5].map((v, id) => ({
    id,
    x: v,
    z: 0,
    role: id === 4 ? 5 : 0,
    index: id === 4 ? 0 : id,
    hp: 100,
  }))
  const enemy = [{ id: 5, x: 15, z: 0, role: 5, index: 0, hp: 100 }]
  const state = persistent ? personal([4, 0, 0, 0, 0, 1]) : undefined
  const rows = []
  for (const t of [0, 0.5, 1, 1.5]) {
    if (t > 0)
      own.forEach((u) => {
        u.x = -3
      })
    const orders = decide(
      { name: 'probe', rules },
      own,
      enemy,
      t,
      [],
      false,
      true,
      false,
      undefined,
      state,
    )
    for (const u of own) u.cmd = orders.find((c) => c.id === u.id)
    rows.push(own.filter((u) => u.cmd.group === 0 || u.cmd.group === 2).map((u) => u.id))
  }
  return rows
}
function personal(counts) {
  return counts.map((n) =>
    Array.from({ length: n }, () => ({ tag: '', memory: Array(16).fill(0) })),
  )
}
export function volley(decide, coordinated) {
  const rule = {
    group: 'bow',
    mode: 'attack',
    target: 'guard',
    score: 'it.hp',
    ...(coordinated ? { targetLimit: 1 } : {}),
  }
  const units = (side, role) =>
    Array.from({ length: 4 }, (_, i) => ({
      id: i + 4 * side,
      role: i === 3 ? 5 : role,
      index: i === 3 ? 0 : i,
      x: side * 8,
      z: i,
      hp: 10 + i,
    }))
  return decide(
    { name: 'probe', rules: [rule] },
    units(0, 2),
    units(1, 0),
    0,
    [],
    false,
    true,
    false,
    undefined,
    coordinated ? personal([0, 0, 3, 0, 0, 1]) : undefined,
  ).map((c) => c.target)
}
export function probe(decide, enabled) {
  return {
    wings: [
      [1, 0, 4, 3],
      [4, 0, 3, 1],
    ].map((x) => diversion(decide, x, enabled)),
    targets: volley(decide, enabled),
  }
}
