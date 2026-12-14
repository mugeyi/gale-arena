// Post-run reduction of frozen outputs only. No engine import.
import { readFileSync } from 'node:fs'
const read = (name) => JSON.parse(readFileSync('m44-prototype/' + name + '.json'))
const { pairs, out } = read('games')
const records = Object.keys(pairs)
  .filter((k) => k.endsWith('on'))
  .map((k) => read('evidence/' + k + '-0.metrics'))
function reduce(records) {
  const roles = {}
  for (const k of [3, 4, 5]) {
    const selected = records.flatMap(({ label, tick, units }) =>
      Object.entries(units)
        .filter(([, v]) => v.k === k)
        .map(([id, v]) => ({ label, id, tick, ...v })),
    )
    const sum = (fn) => selected.reduce((n, v) => n + fn(v), 0)
    const falling = selected.filter((v) => v.exit?.kind === 'fall')
    roles[k] = {
      count: selected.length,
      active: sum((x) => x.exit?.t ?? x.tick),
      peak: Math.max(...selected.map((x) => x.peak)),
      ...Object.fromEntries(
        [
          'added',
          'ramp',
          'high',
          'clip',
          'integral',
          'affected',
          'rest',
          'restSteps',
          'recontact',
          'cancelOrMove',
        ].map((key) => [key, sum((x) => x[key] ?? 0)]),
      ),
      affectedHorses: sum((x) => +(x.affected > 0)),
      recovered: sum((x) => +(x.rest > 0)),
      loose: sum((x) => +(x.exit?.kind === 'loose')),
      both: sum((x) => +(x.exit?.kind === 'both')),
      fall: falling.length,
      fallD: falling.map((x) => x.exit.D),
      exits: selected.filter((x) => x.exit).map((x) => [x.label, x.id, x.exit.t, x.exit.D, x.exit.kind]),
    }
  }
  return roles
}
const cases = {}
for (const record of records) {
  const key = record.label.slice(0, -2)
  const own = record.units
  const leaders = ['a49', 'b49'].map((id) => own[id])
  const hits = record.witnesses.filter((x) => x[15])
  cases[key] = {
    tick: record.tick,
    first: hits[0]?.slice(0, 2),
    caps: [3, 4, 5].map((k) => hits.filter((x) => own[x[1]].k === k).length),
    leaders: leaders.map((x) => [x.peak, x.clip, x.rest, x.exit?.t, x.death]),
    rotation: ['a36', 'a37', 'a38'].map((id) => {
      const u = own[id],
        impact = hits.filter((x) => x[1] === id)
      return {
        id,
        peak: u.peak,
        firstRest: u.firstRest,
        rest: u.rest,
        return: u.returnTick,
        exit: u.exit,
        death: u.death,
        affected: impact.length,
        afterFirstRest: u.firstRest ? impact.filter((x) => x[0] > u.firstRest).length : null,
      }
    }),
  }
}
console.log(
  JSON.stringify(
    {
      bothSides: reduce(records),
      cases,
      common: Object.fromEntries(
        Object.entries(out).map(([k, v]) => [
          k,
          { n: v.n, f: v.f, interaction: v.interaction, branch: v.diff?.tick },
        ]),
      ),
    },
    null,
    2,
  ),
)
