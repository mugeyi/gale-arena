import { chromium } from 'playwright'
import { once } from 'node:events'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { serve } from './server.js'
import { replayMatch, standings } from './arena.js'
import { restore } from './replay.js'
import { report } from './sim.js'
const dir = 'mounts-v24/'
const variants = process.argv.includes('--choices')
const read = (f) => JSON.parse(readFileSync(f + '.json'))
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const host = serve(0)
await once(host, 'listening')
let browser
const errors = [],
  runs = []
try {
  browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
  const p = await browser.newPage({ viewport: { width: 1536, height: 864 } })
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await p.goto('http://127.0.0.1:' + host.address().port)
  await p.waitForFunction(() => !!window.game)
  await p.click('#arena')
  const ready = async (data) => {
    await p.waitForFunction(
      () =>
        /全部换边/.test(document.querySelector('#notice').textContent) ||
        document.querySelector('#notice').dataset.error === 'true',
      null,
      { timeout: variants ? 900000 : 300000 },
    )
    assert.match(await p.textContent('#notice'), /全部换边/)
    assert.match(await p.textContent('#context'), data.spec.rules === 'gale-m4/3' ? /M4\.3/ : /M4\.2/)
    const [download] = await Promise.all([p.waitForEvent('download'), p.click('#saveCup')])
    const web = JSON.parse(readFileSync(await download.path()))
    assert.deepEqual(web, data)
    console.log('PASS', data.rows.length, 'groups including both report and event hashes')
  }
  const jump = async (cup, who, enemy, field, role) => {
    await p.selectOption('#who', String(who))
    await p.selectOption('#against', String(enemy))
    await p.selectOption('#fieldFilter', field)
    const matches = cup.rows.filter(
      (r) => r.i === Math.min(who, enemy) && r.j === Math.max(who, enemy) && r.field === field,
    )
    const swap = +(who > enemy)
    for (const [outcome, result] of [
      ['win', swap],
      ['loss', 1 - swap],
      ['draw', -1],
      ['all', null],
    ]) {
      await p.selectOption('#outcome', outcome)
      assert.equal(
        await p.locator('#matches tbody tr').count(),
        matches.filter((r) => result === null || r.winner === result).length,
      )
    }
    const totals = standings(cup.players, matches).find((v) => v.i === who)
    const choices = {}
    assert.equal(await p.locator('#cupHorses').count(), +!!totals.mounts)
    if (totals.mounts) {
      const line = await p.locator('#cupHorses').innerText(),
        m = totals.mounts
      for (const [text, n] of [
        ['失马生还', m.fallen],
        ['起身', m.recovered],
        ['再参战', m.fought],
        ['起身前阵亡', m.interrupted],
        ['对马有效伤害', m.horseDamage],
      ])
        assert(line.includes(text + ' ' + n), line)
      for (const key of ['firstFall', 'firstAction', 'captain']) {
        const expected = matches.find((r) => r.sides[swap].mounts[key])
        const selector = '#cupHorses button[data-event="' + key + '"]'
        assert.equal(await p.locator(selector).count(), +!!expected)
        if (expected) choices[key] = { selector, expected, first: expected.sides[swap].mounts[key] }
      }
      const perMatch = p.locator('#matches tbody tr button').filter({ hasText: /失马/ })
      const relevant = matches.filter((r) => r.sides[swap].mounts.firstFall)
      assert.equal(await perMatch.count(), relevant.length)
      if (relevant.length)
        choices.row = {
          selector: perMatch.first(),
          expected: relevant[0],
          first: relevant[0].sides[swap].mounts.firstFall,
        }
    }
    for (const key of ['bow', 'rider']) {
      const record = totals.bows[key]
      const expected = matches.find((r) => r.sides[swap].bows[key].firstCut)
      const selector = key === 'bow' ? '#cupBow' : '#cupRider'
      const line = await p
        .locator('#metrics section')
        .nth((key === 'bow' ? 1 : 2) + Number(!!totals.mounts))
        .innerText()
      assert(line.includes('换剑 ' + record.sword + ' / ' + record.draw))
      assert(line.includes('近战命中 ' + record.hits))
      assert(line.includes('有效伤害 ' + record.damage))
      assert.equal(await p.locator(selector).count(), +!!expected)
      if (expected) choices[key] = { selector, expected }
    }
    const { selector, expected } = choices[role]
    const first = choices[role].first ?? expected.sides[swap].bows[role].firstCut
    const index = cup.rows.indexOf(expected)
    const id = first.id % 50
    const name = (variants ? 'choices-' : 'cup-') + runs.length
    await p.locator('#metrics').scrollIntoViewIfNeeded()
    await p.screenshot({ path: dir + name + '.jpg', quality: 89 })
    await (typeof selector === 'string' ? p.locator(selector) : selector).click()
    await p.waitForSelector('#cup', { state: 'hidden', timeout: 60000 })
    assert.equal(await p.inputValue('#member'), String(id))
    const snapshot = await p.evaluate(() => ({ id: game.view.following, report: game.report() }))
    assert.equal(snapshot.id, id)
    assert.equal(snapshot.report.tick, first.tick)
    const match = restore(await replayMatch(cup, index, !!swap))
    const intermediate = hash(snapshot.report)
    assert.equal(intermediate, hash(report(match.tape.seek(first.tick))))
    const note = await p.textContent('#note')
    assert.match(
      note,
      role === 'bow' || role === 'rider' ? /对方格挡|近战命中/ : role === 'firstAction' ? /步行/ : /起身/,
    )
    await p.screenshot({ path: dir + name + '-first.jpg', quality: 92 })
    await p.click('#latest')
    const state = await p.evaluate(() => game.report())
    const packet = { state: hash(state), events: hash(state.events) }
    assert.deepEqual(packet, expected.hashes[swap])
    console.log(name, role, who, field, '#' + id, first.tick, packet.state.slice(0, 12))
    runs.push({
      name,
      role,
      who,
      enemy,
      field,
      swap,
      index,
      id,
      tick: first.tick,
      note,
      intermediate,
      packet,
    })
    await p.click('#arena')
  }
  if (variants) {
    const data = read(dir + 'choices')
    await p.setInputFiles('#cupFile', dir + 'choices.json')
    await ready(data)
    await jump(data, 0, 1, 'standard', 'firstAction')
    await jump(data, 1, 0, 'mounted', 'captain')
    await jump(data, 2, 3, 'bows', 'row')
    await jump(data, 3, 2, 'line', 'firstAction')
    await jump(data, 2, 3, 'mixed', 'captain')
    assert.deepEqual(errors, [])
    writeFileSync(
      dir + 'choices-browser.json',
      JSON.stringify({ edge: browser.version(), fresh: hash(data), runs, errors }, null, 2) + '\n',
    )
  } else {
    const data = read(dir + 'sample')
    const plan = read('mount-plan')
    assert.deepEqual(data.spec.entries[2], plan)
    await p.setInputFiles('#planFiles', 'mount-plan.json')
    await p.waitForFunction(() => document.querySelector('#notice').innerText.includes('离鞍归列'))
    await p.fill('#seeds', '17,53')
    await p.check('#fields input[value=mounted]')
    assert((await p.textContent('#estimate')).includes('24 场'))
    await p.click('#startCup')
    await ready(data)
    await jump(data, 0, 1, 'standard', 'firstFall')
    await jump(data, 1, 0, 'standard', 'firstAction')
    await jump(data, 2, 1, 'standard', 'captain')
    await jump(data, 2, 0, 'mounted', 'row')
    await jump(data, 0, 1, 'standard', 'bow')
    await jump(data, 0, 1, 'mounted', 'rider')
    const hold = read('bows-v23/kit-sample')
    await p.setInputFiles('#cupFile', 'bows-v23/kit-sample.json')
    await ready(hold)
    await jump(hold, 1, 0, 'standard', 'rider')
    await p.setInputFiles('#cupFile', dir + 'sample.json')
    await ready(data)
    await jump(data, 0, 2, 'mounted', 'firstAction')
    assert.deepEqual(errors, [])
    writeFileSync(
      dir + 'cup-browser.json',
      JSON.stringify(
        { edge: browser.version(), fresh: hash(data), holdout: hash(hold), runs, errors },
        null,
        2,
      ) + '\n',
    )
  }
} finally {
  await browser?.close()
  host.close()
}
