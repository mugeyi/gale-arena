// Use the real menu, controls, downloads and launcher in a WebGL browser.
import { chromium } from 'playwright'
import { readFileSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { serve } from './server.js'
import { cases, playExample } from './wheel-cases.js'
import { createTrack, findMoments } from './wheel-tape.js'
import { report } from './sim.js'
import { restore } from './replay.js'
import { inspectPlan } from './arena.js'
import { peel } from './wheel-plan.js'
const dir = 'mounts-v24/wheel/'
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const packet = (x) => ({ state: hash(x), events: hash(x.events) })
const read = (path) => JSON.parse(readFileSync(path))
const schedules = ['screen', 'slant'].flatMap((k) => read(dir + k + '.json').rows)
const errors = [],
  checks = [],
  sizes = []
const host = serve(0)
await once(host, 'listening')
const url = 'http://127.0.0.1:' + host.address().port + '/'
let browser
try {
  browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
  const context = await browser.newContext({
    viewport: { width: 1536, height: 864 },
    acceptDownloads: true,
  })
  context.setDefaultTimeout(70000)
  context.on('page', (p) => {
    p.on('pageerror', (err) => errors.push(err.message))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
  })
  const home = await context.newPage()
  await home.goto(url)
  await home.waitForFunction(() => window.game)
  const [p] = await Promise.all([context.waitForEvent('page'), home.click('#duo')])
  await home.close()
  await p.waitForLoadState('domcontentloaded')
  assert.equal(p.url().split('#')[0], url + 'wheel.html')
  const ready = (slug) => p.waitForFunction((key) => window.duo?.ready && duo.slug === key, slug)
  const snap = async (name) => {
    await p.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))),
        ),
    )
    await p.screenshot({ path: dir + name + '.jpg', quality: 92 })
  }
  const download = async (locator) => {
    const [item] = await Promise.all([p.waitForEvent('download'), locator.click()])
    return read(await item.path())
  }
  const jump = async (t) =>
    p.locator('#seek').evaluate((e, n) => {
      e.value = n
      e.dispatchEvent(new Event('input'))
    }, t)
  let author, launch
  for (const [i, scenario] of cases.entries()) {
    if (i) await p.selectOption('#example', scenario.slug)
    const tracks = [false, true].map((value) => createTrack(scenario, value))
    for (const q of tracks) while (!q.advance()) {}
    await ready(scenario.slug)
    const row = schedules.find((r) => ['seed', 'j', 'slopes', 'field'].every((k) => r[k] === scenario[k]))
    const expected = [row.base.hashes[0], row.slant.hashes[0]]
    assert.deepEqual(
      tracks.map((q) => packet(report(q.b))),
      expected,
    )
    const actual = (await p.evaluate(() => duo.final())).map(packet)
    assert.deepEqual(actual, expected)
    const id = scenario.id
    const marks = findMoments(tracks, id)
    const choices = await p
      .locator('#moments button')
      .evaluateAll((els) => els.map((e) => [e.textContent, +e.dataset.tick]))
    assert.deepEqual(choices, marks.entries)
    assert.equal(marks.first, row.slant.start.tick + 1)
    const phases = []
    async function status(tick, who = id) {
      const snapshot = await p.evaluate(() => ({
        id: duo.id,
        now: duo.tick,
        paused: !duo.playing,
        states: duo.reports(),
        pins: Array.from(document.querySelectorAll('.pin'), (e) => !e.hidden),
        speeds: Array.from(document.querySelectorAll('.velocity b'), (e) => e.textContent),
      }))
      assert.equal(snapshot.now, tick)
      assert.equal(snapshot.id, who)
      assert(snapshot.paused)
      const seen = snapshot.states.map(packet)
      const refs = tracks.map((q) => report(q.tape.seek(Math.min(tick, q.b.tick))))
      assert.deepEqual(seen, refs.map(packet))
      for (const [k, q] of tracks.entries()) {
        const t = refs[k].tick
        const value = q.people.get(who).pace[t]
        assert.equal(snapshot.speeds[k], value == null ? '—' : value.toFixed(2))
      }
      phases.push({ who, tick, pins: snapshot.pins, hashes: seen })
    }
    await status(marks.beginning)
    const start = marks.first
    await jump(start - 1)
    await status(start - 1)
    const before = await p.evaluate(() => duo.reports())
    assert.deepEqual(before[0].events, before[1].events)
    assert.deepEqual(
      before[0].units.map((u) => [u.x, u.z, u.a, u.hp]),
      before[1].units.map((u) => [u.x, u.z, u.a, u.hp]),
    )
    for (const [k, [caption, tick]] of choices.entries()) {
      await p.locator('#moments button').nth(k).click()
      await status(tick)
      if (tick === start) {
        assert(phases.at(-1).pins.every(Boolean))
        await snap(scenario.slug + '-start')
      }
      if (caption === '恢复高速' || caption.includes('冲击')) await snap(scenario.slug + '-' + tick)
    }
    assert.equal(await p.locator('.end:visible').count(), 2)
    const firstEnd = Math.min(...tracks.map((q) => q.b.tick))
    await jump(firstEnd)
    await status(firstEnd)
    assert.equal(await p.locator('.end:visible').count(), 1)
    assert.equal(await p.locator('#events option').count(), marks.list.length + 1)
    const selected = marks.list[Math.floor(marks.list.length * 0.5)]
    await p.selectOption('#events', { index: 1 + marks.list.indexOf(selected) })
    await status(selected.at)
    const another = Array.from(tracks[0].people.keys()).find((n) => n !== id)
    await p.selectOption('#person', String(another))
    await status(selected.at, another)
    await p.selectOption('#person', String(id))
    await jump(marks.first)
    if (i === 0) {
      await p.click('#next')
      await status(start + 1)
      await p.keyboard.press('ArrowLeft')
      await status(start)
      await p.keyboard.press('Shift+ArrowLeft')
      await status(start - 20)
      await p.click('#quality')
      await status(start - 20)
      await p.click('#above')
      await p.click('#wide')
      assert.deepEqual(await p.evaluate(() => duo.cameras.map((c) => c[0])), [-1, -1])
      await p.keyboard.press('v')
      assert.deepEqual(await p.evaluate(() => duo.cameras.map((c) => c[0])), [id, id])
      await p.click('#help')
      await p.keyboard.press('Escape')
      await p.selectOption('#speed', '4')
      await p.click('#play')
      await p.waitForFunction((t) => duo.tick > t, start + 12)
      await p.keyboard.press('Space')
      const paused = await p.evaluate(() => duo.tick)
      await p.waitForTimeout(320)
      assert.equal(await p.evaluate(() => duo.tick), paused)
      await jump(start)
      await status(start)
      await p.click('#quality')
      const canvas = p.locator('.view').first()
      const rect = await canvas.boundingBox()
      await p.mouse.move(rect.x + 130, rect.y + 94)
      await p.mouse.down()
      await p.mouse.move(rect.x + 196, rect.y + 124, { steps: 6 })
      await p.mouse.up()
      assert.deepEqual(await p.evaluate(() => duo.cameras.map((c) => c[0])), [-1, id])
      await p.click('#follow')
      await status(start)
      const plan = await download(p.locator('#export'))
      assert.deepEqual(plan, peel('slant'))
      author = await inspectPlan(plan)
      for (const n of [0, 1]) {
        const archive = await download(p.locator('.save').nth(n))
        assert.equal(archive.version, 10)
        assert.deepEqual(packet(report(restore(archive).b)), expected[n])
      }
      const [tab] = await Promise.all([context.waitForEvent('page'), p.click('#try')])
      await tab.waitForLoadState()
      await tab.waitForFunction(() => window.game)
      const match = await tab.evaluate(() => ({ plans: game.battle.plans, state: game.report() }))
      const node = playExample(scenario, true)
      assert.deepEqual(match.plans, node.plans)
      assert.equal(hash(match.state), hash(report(node)))
      launch = hash(match.state)
      await tab.click('#play')
      await tab.waitForFunction(() => game.battle.tick > 4)
      await tab.close()
      await jump(276)
      await status(276)
      await snap('split')
      for (const [width, height] of [
        [1920, 1080],
        [1366, 768],
        [1280, 720],
        [1152, 648],
        [1024, 768],
        [844, 390],
        [390, 844],
        [1536, 864],
      ]) {
        await p.setViewportSize({ width, height })
        await snap('size-' + width)
        const layout = await p.evaluate(() => ({
          w: document.documentElement.scrollWidth - innerWidth,
          h: document.documentElement.scrollHeight - innerHeight,
          sizes: [...document.querySelectorAll('.view')].map((c) => [
            c.clientWidth,
            c.clientHeight,
            c.width,
            c.height,
          ]),
          clipped: [
            ...document.querySelectorAll('button, .arm, .state, header, #bar, .conditions, .legend'),
          ]
            .filter((e) => e.scrollWidth > e.clientWidth + 1)
            .map((e) => e.id || e.className || e.textContent),
        }))
        console.log(width, JSON.stringify(layout))
        sizes.push({ width, height, ...layout })
      }
    }
    checks.push({ name: scenario.slug, id, actual, phases, choices })
    console.log('PASS', scenario.slug, phases.length, 'paired states')
  }
  assert.deepEqual(errors, [])
  writeFileSync(
    dir + 'web.json',
    JSON.stringify({ edge: browser.version(), checks, errors, sizes, author, launch }, null, 2) + '\n',
  )
  for (const s of sizes) {
    assert.equal(s.w, 0, 'overflow ' + s.width)
    assert.equal(s.clipped.length, 0, 'clipped ' + s.width)
    assert.equal(s.h, 0, 'vertical overflow ' + s.width)
    for (const [w, h, x, y] of s.sizes)
      assert(w > 200 && h > 135 && Math.abs(w - x) <= 1 && Math.abs(h - y) <= 1)
  }
  console.log('PASS synchronized browser comparisons, launcher, exports, 8 sizes')
} finally {
  await browser?.close()
  host.close()
}
