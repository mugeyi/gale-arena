import { plans } from './orders.js'
export function variant(key) {
  if (key === 'trend') return structuredClone(plans[11])
  if (key === 'adaptive') return structuredClone(plans[10])
  const p = structuredClone(plans[9])
  const add = []
  if (key.includes('P'))
    add.push({ group: 'pike', mode: 'hold', at: [-9.15, 0], leash: 2, gap: 1.16, until: 38 })
  if (key.includes('R')) add.push({ group: 'rider', mode: 'hold', at: [-12, -11], cols: 3, until: 31 })
  if (key.includes('C')) add.push({ group: 'lance', mode: 'hold', at: [-12, 11], cols: 4, until: 24 })
  if (key.includes('B')) add.push({ group: 'bow', mode: 'attack', target: 'bow', ignore: 4, until: 38 })
  if (key.includes('L')) add.push({ group: 'lord', mode: 'hold', at: [-27, 0], until: 45 })
  if (key.includes('F'))
    add.push({ group: 'guard', mode: 'hold', at: [-8, 0], gap: 1.16, leash: 1, until: 38 })
  if (key.includes('S'))
    add.push({ group: 'pike', mode: 'hold', at: [-7, 0], gap: 1.16, leash: 1, until: 38 })
  if (key.includes('A')) add.push({ group: 'lance', mode: 'attack', target: 'bow', ignore: 2.4, until: 38 })
  if (key.includes('T'))
    add.push({ group: 'lance', mode: 'attack', target: 'lord', ignore: 1.7, until: 38 })
  if (key.includes('K')) add.push({ group: 'rider', mode: 'kite', target: 'guard', range: 14, until: 38 })
  p.rules.splice(2, 0, ...add)
  return p
}
