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
const path = 'bows-v23/' + (close ? 'close/' : '')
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
    const first = a.events.find((e) => e[4])[0]
    const death = a.events.find((e) => e[1] === 'death')[0]
    const from = first,
      to = first + 300
    assert(death > first)
    if (close) assert(a.units[43].k === 4 && (!a.units[43].dead || a.units[43].dead > 565))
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
      row.handover = range(265, 565)
      assert.equal(row.hundred.leastAlive, 100)
      assert.equal(row.battle.visible, row.battle.frames)
      console.log('100 engaged', row.hundred, 'combat', row.battle)
      writeFileSync(
        path + 'frames-' + (sync ? 'sync-' : '') + level + '.json',
        JSON.stringify(frames.filter((r) => r[1] >= from && r[1] < Math.max(to, 565))),
      )
    }
  } else {
    const reverse = finish(init(17, plans[1], plans[0]))
    mirror(a, reverse)
    await reset(0, 1)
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
    await p.click('.loadouts summary')
    await screen('game-end')
    await p.locator('.loadouts button').first().click()
    assert.match(await p.textContent('#note'), /剑盾/)
    const choices = await p.locator('#jumps option').evaluateAll((els) => els.map((e) => e.textContent))
    const run = choices.find((t) => t.includes('首次冲锋前 1 秒'))
    assert(run)
    await p.selectOption('#jumps', { label: run })
    assert.match(await p.textContent('#note'), /助跑/)
    first.run = await p.textContent('#note')
    await screen('game-run')
    first.jumps = []
    for (const match of ['开始换剑', '剑盾就绪', '首次挥剑命中', '开始回枪', '回枪就绪']) {
      const label = choices.find((t) => t.includes('枪骑 #') && t.includes(match))
      assert(label, match)
      await p.selectOption('#jumps', { label })
      const id = +label.match(/#(\d+)/)[1]
      assert.equal(+(await p.inputValue('#member')), id)
      assert.equal(await p.evaluate(() => game.view.following), id)
      const note = await p.textContent('#note')
      assert.match(note, /自动/)
      first.jumps.push({ label, id, note })
      if (match === '开始换剑') {
        assert.match(note, /换剑.*受阻/)
        await screen('game-review')
        const t = await tick()
        await p.click('#back')
        assert.equal(await tick(), t - 1)
        await p.click('#next')
        assert.equal(await tick(), t)
      }
    }
    const waitFile = p.waitForEvent('download')
    await p.click('#save')
    const saved = JSON.parse(readFileSync(await (await waitFile).path(), 'utf8'))
    assert.equal(saved.version, 9)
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
    await same(expected, 'downloaded v9 file imported and re-run')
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
