import { limits } from './plan-limits.js'

// The original role and ordinal survive dismounts and casualties. Neither
// global unit IDs nor the changing position in the live array identify a slot.
export function tacticalState(counts) {
  return [...counts, 1].map((n) =>
    Array.from({ length: n }, () => ({
      tag: '',
      memory: Array(limits.unitRegisters).fill(0),
    })),
  )
}

// Snapshot before either program runs. A tag is a strategy-owned roster,
// independent of the current order, geometric column and movement feedback.
export function signals(allies, state) {
  const teams = new Map()
  for (const u of allies) {
    const { tag, memory } = state[u.role][u.index]
    if (!tag) continue
    if (!teams.has(tag)) teams.set(tag, { size: 0, cx: 0, cz: 0, hp: 0 })
    const row = teams.get(tag)
    row.size++
    row.cx += u.x
    row.cz += u.z
    row.hp += u.hp
    for (let i = 0; i < memory.length; i++) {
      const name = 'u' + i
      row[name] = (row[name] ?? 0) + memory[i]
    }
  }
  for (const row of teams.values()) {
    row.cx /= row.size
    row.cz /= row.size
  }
  return teams
}
