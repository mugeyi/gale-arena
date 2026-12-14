// Edge runs the production app on loopback. The CLI side never imports a renderer.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { cpus, totalmem, release } from 'node:os'
import { chromium } from 'playwright'
import { serve } from './server.js'
import { init, finish, report } from './sim.js'
import { restore } from './replay.js'
import { plans, presets } from './orders.js'
import { mirror } from './arena.js'
import { kitPlan } from './riding-display.js'
const bench = process.argv.includes('--performance')
const sync = bench && !process.argv.includes('--natural')
const close = bench && process.argv.includes('--close')
const path = 'mounts-v24/' + (close ? 'close/' : '')
mkdirSync(path, { recursive: true })
const hash = (obj) => createHash('sha256').update(JSON.stringify(obj)).digest('hex')
const server = serve(0)
const browser = await chromium.launch({
  channel: 'msedge',
  headless: !bench,
  args: [
    '--enable-gpu',
    '--use-angle=d3d11',
    ...(bench
      ? [
          '--disable-backgrounding-occluded-windows',
          '--disable-features=CalculateNativeWinOcclusion',
          '--disable-renderer-backgrounding',
          '--disable-background-timer-throttling',
        ]
      : []),
  ],
})
try {
  const errors = [],
    matches = []
  const p = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  const root = 'http://127.0.0.1:' + server.address().port
  await p.goto(root)
  await p.waitForFunction(() => !!window.game)
  await p.bringToFront()
  const hardware = await p.evaluate(() => {
    const gl = game.view.renderer.getContext()
    return {
      gpu: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),
      width: gl.drawingBufferWidth,
      height: gl.drawingBufferHeight,
      dpr: devicePixelRatio,
    }
  })
  Object.assign(hardware, {
    edge: browser.version(),
    windows: release(),
    cpu: cpus()[0].model,
    memoryMiB: Math.round(totalmem() / 1048576),
    headed: bench,
    syncPixel: sync,
    avoidBackgroundThrottling: bench,
  })
  console.log(hardware)
  assert.equal(hardware.width, 1920)
  assert.equal(hardware.height, 1080)
  const rate = (i) => p.locator('#rates button').nth(i).click()
  const tick = () => p.evaluate(() => game.battle.tick)
  const until = (n) => p.waitForFunction((n) => game.battle.tick >= n, n)
  const finishUI = async () =>
    await p.waitForFunction(() => game.battle.result, null, { timeout: 155000 })
  const screen = (name) => p.screenshot({ path: path + name + '.jpg', quality: 92 })
  const same = async (expected, method) => {
    const actual = await p.evaluate(() => game.report())
    if (hash(actual) !== hash(expected)) {
      const fields = []
      const diff = (a, b, p = '') => {
        if (a === b || fields.length > 26) return
        if (a && b && typeof a === 'object' && typeof b === 'object') {
          for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], p + '.' + k)
        } else fields.push([p, a, b])
      }
      diff(actual, expected)
      console.log(JSON.stringify(fields))
      writeFileSync(path + 'different.json', JSON.stringify({ actual, expected, method }))
    }
    assert.equal(hash(actual.events), hash(expected.events))
    assert.equal(hash(actual), hash(expected))
    const row = {
      method,
      quality: await p.textContent('#quality'),
      result: actual.result,
      units: actual.units.length,
      count: actual.events.length,
      events: hash(actual.events),
      state: hash(actual),
    }
    matches.push(row)
    console.log(method, row.result, row.count, row.state.slice(0, 12))
    return row
  }
  const reset = async (i, j) => {
    await p.click('#reset')
    await p.selectOption('aside.red select', String(i))
    await p.selectOption('aside.blue select', String(j))
    assert.equal(await tick(), 0)
  }
  const a = finish(init(17)),
    expected = report(a)
  if (bench) {
    const first = a.events.find((e) => e[4] || e[7])[0]
    const death = a.events.find((e) => e[1] === 'death')[0]
    const from = first,
      to = first + 300
    assert(death > first)
    if (close)
      assert(
        a.units[43].k === 4 &&
          (!a.units[43].dead || (a.units[43].dead > 821 && a.units[43].fall === 728)),
      )
    for (const level of ['high', 'low']) {
      await reset(0, 1)
      if (level === 'low') await p.click('#quality')
      if (close) await p.evaluate(() => game.view.focus(game.battle.units[43], game.battle.units))
      await rate(1)
      await p.waitForTimeout(1000)
      const size = await p.evaluate(() => {
        const gl = game.view.renderer.getContext()
        return [gl.drawingBufferWidth, gl.drawingBufferHeight]
      })
      assert.deepEqual(size, [1920, 1080])
      await p.evaluate((sync) => {
        const view = game.view
        if (!window.frameProbe) {
          window.frameProbe = true
          const draw = view.draw
          const gl = view.renderer.getContext(),
            pixel = new Uint8Array(4)
          view.draw = (...args) => {
            const start = performance.now()
            draw(...args)
            if (sync) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
            const now = performance.now()
            window.samples.push([
              now - window.lastFrame,
              game.battle.tick,
              game.battle.units.filter((u) => u.hp).length,
              now - start,
              +!document.hidden,
              +document.hasFocus(),
              view.following,
              view.renderer.info.render.calls,
              view.renderer.info.render.triangles,
            ])
            window.lastFrame = now
          }
        }
        window.lastFrame = performance.now()
        window.samples = []
      }, sync)
      await p.click('#play')
      const check = async () =>
        p.evaluate(() => [
          game.battle.tick,
          window.samples.length,
          document.visibilityState,
          document.hasFocus(),
          document.querySelector('#phase').textContent,
        ])
      await p.waitForTimeout(3500)
      console.log('live', await check())
      if ((await tick()) < 8) {
        await screen('bench-stopped')
        throw Error('Animation loop suspended')
      }
      try {
        await finishUI()
      } catch (err) {
        console.log('stalled', await check())
        throw err
      }
      const frames = await p.evaluate(() => window.samples)
      const row = await same(expected, '1x-' + level)
      row.viewport = size
      row.tracked = close ? 43 : null
      const range = (start, end) => {
        const list = frames.filter((f) => f[1] >= start && f[1] < end)
        if (close) assert(list.every((f) => f[6] === 43))
        assert(list.every((f) => f[7] > 0 && f[8] > 0))
        const times = list.map((f) => f[0]).sort((a, b) => a - b)
        const n = times.length
        assert(n > 20)
        const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length
        const round = (n) => +n.toFixed(3)
        return {
          from: start,
          until: end,
          frames: n,
          alive: [list[0][2], list.at(-1)[2]],
          leastAlive: Math.min(...list.map((x) => x[2])),
          avgMs: round(avg(times)),
          fps: round(1000 / avg(times)),
          p95: round(times[Math.ceil(n * 0.95) - 1]),
          p99: round(times[Math.ceil(n * 0.99) - 1]),
          low1: round(1000 / avg(times.slice(-Math.ceil(n * 0.01)))),
          drawMs: round(avg(list.map((x) => x[3]))),
          calls: Math.round(avg(list.map((x) => x[7]))),
          triangles: Math.round(avg(list.map((x) => x[8]))),
          visible: list.filter((x) => x[4]).length,
          focused: list.filter((x) => x[5]).length,
          over100: times.filter((x) => x > 100).length,
        }
      }
      row.hundred = range(first, death)
      row.battle = range(from, to)
      row.crowd = range(370, 475)
      row.handover = range(698, 821)
      row.exits = range(270, 350)
      row.whole = range(first, a.tick)
      assert.equal(row.whole.visible, row.whole.frames)
      assert.equal(row.hundred.leastAlive, 100)
      assert.equal(row.battle.visible, row.battle.frames)
      console.log('100 engaged', row.hundred, 'combat', row.battle)
      writeFileSync(
        path + 'frames-' + (sync ? 'sync-' : '') + level + '.json',
        JSON.stringify(frames.filter((r) => r[1] >= from && r[1] < a.tick)),
      )
    }
  } else {
    const reverse = finish(init(17, plans[1], plans[0]))
    mirror(a, reverse)
    await reset(0, 1)
    assert.equal(await p.locator('aside .mountLine:visible').count(), 6)
    assert.match(await p.locator('aside.red .mountLine').first().textContent(), /66 \/ 66/)
    await screen('game-start')
    await rate(3)
    await p.click('#play')
    await until(46)
    await p.click('#play')
    const pause = await tick()
    await p.waitForTimeout(350)
    assert.equal(await tick(), pause)
    await p.locator('aside.red button').nth(4).click()
    await p.waitForSelector('#ridehud')
    await screen('game-focus')
    await p.click('#play')
    await until(150)
    await p.click('#home')
    await until(270)
    await screen('game-clash')
    await finishUI()
    const first = await same(expected, '4x, paused, followed cavalry')
    first.paused = pause
    await p.click('.mountDebrief summary')
    await p.locator('.mountDebrief').scrollIntoViewIfNeeded()
    await screen('game-end')
    const cue = p.locator('.mountDebrief [data-time]').first()
    const selected = +(await cue.getAttribute('data-id'))
    const event = +(await cue.getAttribute('data-time'))
    await cue.click()
    assert.equal(await tick(), event)
    assert.equal(+(await p.inputValue('#member')), selected)
    assert.match(await p.textContent('#note'), /起身/)
    await screen('game-review')
    first.jumps = []
    for (const match of [
      '首次冲锋前 1 秒',
      '坐骑首次受击',
      '首次失马生还',
      '首次起身',
      '失马后首次近战命中',
      '失马后首次步射',
      '首次无主马退场',
    ]) {
      const choices = await p
        .locator('#jumps > option[data-rider]')
        .evaluateAll((els) =>
          els.map((el) => ({ label: el.textContent, id: +el.dataset.rider, tick: +el.value })),
        )
      const target = choices.find((q) => q.label.includes(match))
      assert(target, match)
      const { label, id, tick: t } = target
      await p.selectOption('#jumps', { label })
      assert.equal(+(await p.inputValue('#member')), id)
      assert.equal(await p.evaluate(() => game.view.following), id)
      const note = await p.textContent('#note')
      first.jumps.push({ label, id, note, tick: t })
      assert.equal(await tick(), t)
      if (match === '首次失马生还') {
        assert.match(note, /坐骑倒地.*起身/)
        await p.click('#back')
        assert.equal(await tick(), t - 1)
        assert.match(await p.textContent('#note'), /坐骑 [0-9]+ \/ 66/)
        await p.click('#next')
        assert.equal(await tick(), t)
        await p.click('#inspect')
        assert.match(await p.locator('#ridehud em').textContent(), /坐骑倒地/)
        await screen('game-actual')
        await p.click('#inspect')
      }
      if (match === '首次起身') assert.match(note, /步行/)
      if (match === '失马后首次步射') assert.match(note, /已放箭/)
      if (match === '首次无主马退场') assert.match(note, /无主马/)
    }
    const waitFile = p.waitForEvent('download')
    await p.click('#save')
    const saved = JSON.parse(readFileSync(await (await waitFile).path(), 'utf8'))
    assert.equal(saved.version, 10)
    writeFileSync(path + 'replay-17.json', JSON.stringify(saved))
    assert.equal(hash(report(restore(saved).b)), hash(expected))
    await p.click('#latest')
    assert.equal(hash(await p.evaluate(() => game.report())), hash(expected))
    await p.click('#inspect')
    await reset(1, 0)
    await p.click('#quality')
    await rate(3)
    await p.click('#play')
    await finishUI()
    await same(report(reverse), '4x, red and blue exchanged')
    await reset(0, 1)
    await p.click('#settings')
    await p.setInputFiles('#file', {
      name: 'replay.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(saved)),
    })
    await p.click('#panel .primary')
    await p.waitForSelector('#scrub')
    await p.click('#latest')
    await same(expected, 'downloaded v10 file imported and re-run')
    await p.click('#inspect')
    await reset(1, 1)
    await p.click('#settings')
    await p.selectOption('#kit0', 'preferPrimary')
    await p.selectOption('#kit1', 'preferSidearm')
    await p.selectOption('#kitbow0', 'preferSidearm')
    await p.selectOption('#kitbow1', 'preferPrimary')
    await p.selectOption('#kitrider0', 'preferPrimary')
    await p.selectOption('#kitrider1', 'preferSidearm')
    await p.selectOption('#preset', 'mounted')
    await p.selectOption('#slopes', '1')
    await p.fill('#seed', '143')
    await screen('game-options')
    for (const [width, height] of [
      [1920, 1080],
      [1366, 768],
      [1024, 640],
      [390, 844],
    ]) {
      await p.setViewportSize({ width, height })
      assert(
        await p.evaluate(() => {
          const row = document.querySelector('.kitPrefs')
          const title = row.firstElementChild.getBoundingClientRect()
          const inner = row.getBoundingClientRect()
          return (
            title.height <= 25 &&
            ['#kit0', '#kit1', '#kitbow0', '#kitbow1', '#kitrider0', '#kitrider1'].every((s) => {
              const b = document.querySelector(s).getBoundingClientRect()
              return b.width >= 110 && b.right <= inner.right + 1
            })
          )
        }),
        'unreadable preferences at ' + width,
      )
    }
    await p.setViewportSize({ width: 1920, height: 1080 })
    await p.click('#panel .primary')
    const left = kitPlan(plans[1], {
        lance: 'preferPrimary',
        bow: 'preferSidearm',
        rider: 'preferPrimary',
      }),
      right = kitPlan(plans[1], { lance: 'preferSidearm', bow: 'preferPrimary', rider: 'preferSidearm' })
    assert.deepEqual(await p.evaluate(() => game.battle.plans), [left, right])
    await rate(3)
    await p.click('#play')
    await finishUI()
    const other = finish(
      init(143, left, right, presets.mounted, presets.mounted, false, false, true, true, true),
    )
    await same(report(other), '4x, slopes, same plan, primary vs sidearm')
    await p.click('.bowDebrief summary')
    await p.locator('.bowDebrief').scrollIntoViewIfNeeded()
    await screen('bow-summary')
    const buttons = p.locator('.bowDebrief [data-time]')
    assert((await buttons.count()) > 0)
    const jump = +(await buttons.first().getAttribute('data-time'))
    const id = +(await buttons.first().getAttribute('data-id'))
    await buttons.first().click()
    assert.equal(await tick(), jump)
    assert.equal(+(await p.inputValue('#member')), id)
    assert.equal(await p.evaluate(() => game.view.following), id)
    await screen('bow-jump')
    await p.click('#inspect')
    await p.click('#reset')
    await p.selectOption('aside.red select', '2')
    await p.click('#settings')
    for (const key of ['kit', 'kitbow', 'kitrider']) {
      assert.equal(await p.inputValue('#' + key + '0'), '')
      assert.notEqual(await p.inputValue('#' + key + '1'), '')
    }
    await p.click('#cancel')
    const cases = await p.evaluate(async () => {
      const { init, step, report } = await import('./sim.js')
      const attack = { name: 'A', rules: [{ group: '*', mode: 'attack' }] }
      return [
        [1, 100],
        [100, 1],
        [1, 1],
      ].map((hp) => {
        const b = init(7, attack, attack, [0, 0, 0, 0, 0])
        b.units.forEach((u, i) => {
          u.x = i ? 0.82 : -0.82
          u.hp = hp[i]
        })
        for (let i = 0; i < 5; i++) step(b)
        if (b.result) throw Error('premature death')
        step(b)
        const after = JSON.stringify(report(b))
        for (let i = 0; i < 10; i++) step(b)
        if (after !== JSON.stringify(report(b))) throw Error('late mutation')
        return b.result
      })
    })
    assert.deepEqual(
      cases.map((c) => [c.winner, c.reason, c.tick]),
      [
        [1, 'commander', 6],
        [0, 'commander', 6],
        [-1, 'both', 6],
      ],
    )
    first.commanders = cases
    first.exits = await p.evaluate(async () => {
      const { init, step, report, limit } = await import('./sim.js')
      const plan = { name: '静止', rules: [{ group: '*', mode: 'hold', at: [-52, 0], after: 119.9 }] }
      const rows = []
      for (const start of [0, limit - 1])
        for (const falls of [
          [1, 1],
          [2, 1],
          [1, 2],
          [3, 3],
          [1, 3],
          [3, 1],
          [0, 0],
        ]) {
          const b = init(12, plan, plan, [0, 0, 0, 0, 0])
          b.tick = start
          for (let id = 0; id < 2; id++) {
            const u = b.units[id]
            for (const flag of [1, 2])
              if (falls[id] & flag)
                b.arrows.push({
                  id: 1 - id,
                  sx: 0,
                  sz: 0,
                  x: u.x + (flag === 1 ? 0.56 * u.sign : 0),
                  z: u.z,
                  power: 500,
                  start: b.tick - 3,
                  end: b.tick + 1,
                })
          }
          step(b)
          const reason = falls.every((x) => x > 1)
            ? 'both'
            : falls.some((x) => x > 1)
              ? 'commander'
              : start
                ? 'timeout'
                : null
          if ((b.result?.reason ?? null) !== reason || b.tick !== start + 1) throw Error('boundary')
          if (reason === 'commander' && b.result.winner !== +(falls[0] > 1)) throw Error('winner')
          if (b.result) {
            const x = JSON.stringify(report(b))
            step(b)
            if (x !== JSON.stringify(report(b))) throw Error('settled')
          }
          rows.push({
            start,
            falls,
            result: b.result,
            hp: b.units.map((u) => u.hp),
            horse: b.mounts.map((m) => m.hp),
          })
        }
      return rows
    })
  }
  assert.deepEqual(errors, [])
  writeFileSync(
    path + (bench ? (sync ? 'performance-sync' : 'performance') : 'browser') + '.json',
    JSON.stringify({ hardware, matches, errors }, null, 2) + '\n',
  )
} finally {
  await browser.close()
  server.close()
}
