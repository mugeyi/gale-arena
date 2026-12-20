// The same task with two sizes. Unrolling just one score per grid cell
// already consumes the old program slots before tracking the best coordinates.
export const attack = { group: '*', mode: 'attack' }
export function unrolled(side) {
  return {
    name: '搜索对照',
    program: Array.from({ length: side * side }, (_, i) => [
      'm0',
      ['countIn', 'enemies', i % side, Math.floor(i / side), 5],
    ]),
    rules: [attack],
  }
}
export const nested = {
  name: '双层观察',
  program: [['m0', ['sum', 'allies', ['least', 'enemies', 'it.x']]]],
  rules: [attack],
}
export async function baseline(inspect) {
  const results = []
  for (const p of [unrolled(8), unrolled(16), nested]) {
    try {
      results.push(await inspect(p))
    } catch (error) {
      results.push(error.message)
    }
  }
  return results
}
