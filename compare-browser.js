// End-to-end checks on self-selected strategies, file permissions, motion,
// WebGL controls, full exports and the handoff to the active battlefield.
import { chromium } from 'playwright'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { serve } from './server.js'
import { init, report } from './sim.js'
import { recording, restore } from './replay.js'
import { plans, presets } from './orders.js'
import { mirror } from './arena.js'
import { prepareComparison, camps } from './compare-setup.js'
import {
  compareTrack,
  diffMoments,
  firstDifference,
  commandTag,
  personTag,
  gearTag,
} from './compare-track.js'
const dir = 'mounts-v24/compare/'
mkdirSync(dir, { recursive: true })
const read = (f) => JSON.parse(readFileSync(f))
const sha = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const packet = (s) => ({ state: sha(s), events: sha(s.events) })
const config = {
  seed: 173,
  field: 'standard',
  slopes: false,
  entries: [plans[1], plans[1], plans[4]],
  prefs: [{}, { lance: 'preferPrimary' }],
}
const uploaded = {
  seed: 0,
  field: 'mounted',
  slopes: true,
  entries: ['mount-plan', 'wheel-plan', 'bow-plan'].map((f) => read(f + '.json')),
  prefs: [{}, {}],
}
const same = {
  seed: 4294967295,
  field: 'line',
  slopes: false,
  entries: [plans[9], plans[9], plans[4]],
  prefs: [{}, {}],
}
const host = serve(0)
await once(host, 'listening')
const url = 'http://127.0.0.1:' + host.address().port + '/'
const errors = [],
  checks = [],
  sizes = [],
  rejects = []
let browser, p
try {
  browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
  const ctx = await browser.newContext({ viewport: { width: 1536, height: 864 }, acceptDownloads: true })
  ctx.setDefaultTimeout(80000)
  ctx.on('page', (q) => {
    q.on('pageerror', (e) => errors.push(e.message))
    q.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    q.on('request', (r) => {
      // Edge displays its own download shelf in the newly created context.
      if (/^edge:\/\/(downloads-hub|fileicon|resources)\//.test(r.url())) return
      if (!r.url().startsWith(url) && !r.url().startsWith('blob:' + url) && !r.url().startsWith('data:'))
        errors.push(r.url())
    })
  })
  p = await ctx.newPage()
  const snap = async (name) => {
    await p.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done))),
        ),
    )
    await p.screenshot({ path: dir + name + '.jpg', quality: 93 })
  }
  const ready = () =>
    p.waitForFunction(
      () => window.duo?.ready && duo.slug === 'compare' && !document.querySelector('#setup').open,
    )
  const submit = '#comparison [type=submit]'
  const jump = (t) =>
    p.locator('#seek').evaluate((slider, n) => {
      slider.value = n
      slider.dispatchEvent(new Event('input'))
    }, t)
  const download = async (locator) => {
    const [item] = await Promise.all([p.waitForEvent('download'), locator.click()])
    return read(await item.path())
  }
  const sizeCheck = async (dialog, prefix) => {
    for (const [width, height] of [
      [1920, 1080],
      [1366, 768],
      [1152, 648],
      [1024, 640],
      [844, 390],
      [768, 540],
      [667, 375],
      [375, 667],
      [360, 740],
      [390, 844],
      [1536, 864],
    ]) {
      await p.setViewportSize({ width, height })
      await snap(prefix + '-' + width)
      const result = await p.evaluate(() => {
        const el = document.querySelector('#setup')
        const own = el.open ? el : document
        const selector = el.open
          ? 'section, button, .pick, .setup-actions'
          : 'header, .record .arm, .state, .tag, #bar, .legend, .conditions, #bar button, #tools button, .count'
        const clips = [...own.querySelectorAll(selector)]
          .filter((e) => e.scrollWidth > e.clientWidth + 1)
          .map((e) => e.id || e.className || e.tagName)
        const body = document.documentElement
        return {
          open: el.open,
          clips,
          dx: body.scrollWidth - innerWidth,
          dy: body.scrollHeight - innerHeight,
          dialogX: el.scrollWidth - el.clientWidth,
          dialogY: el.scrollHeight - el.clientHeight,
          canvases: duo.cameras.map((a) => a.slice(1)),
        }
      })
      console.log(
        'layout',
        prefix,
        width,
        result.dx,
        result.dy,
        result.dialogX,
        result.dialogY,
        result.clips,
      )
      sizes.push({ width, height, ...result })
      assert.equal(result.open, dialog)
    }
  }
  async function check(label, input, inverseOf = null) {
    const camp = input.camp ?? 0
    const tag = label + (camp ? '-blue' : '-red')
    const spec = await prepareComparison(input)
    const units = presets[input.field]
    const make = (side) =>
      init(
        input.seed,
        spec.entries[camp ? 2 : +side],
        spec.entries[camp ? +side : 2],
        units,
        units,
        false,
        false,
        true,
        true,
        input.slopes,
      )
    const tracks = [false, true].map((side) => compareTrack(make(side), recording, side, camp))
    for (const tr of tracks) while (!tr.advance()) {}
    const expected = tracks.map((q) => packet(report(q.b)))
    const suggested = firstDifference(tracks)
    await ready()
    assert.deepEqual((await p.evaluate(() => duo.final())).map(packet), expected)
    assert.equal(await p.locator('#person option').count(), 50)
    assert.equal(await p.locator('#person optgroup').count(), 6)
    assert.equal(await p.evaluate(() => duo.camp), camp)
    assert.equal(await p.locator('#flip').textContent(), camps[camp] + ' ⇄ 换边')
    assert.equal(await p.locator('#person').getAttribute('aria-label'), '选择' + camps[camp] + '成员')
    assert((await p.textContent('#field')).includes(spec.entries[2].name))
    const mirrorStatus = await p.locator('#field').getAttribute('data-mirror')
    assert.equal(mirrorStatus, inverseOf ? '两场对称' : '')
    if (inverseOf) {
      for (let i = 0; i < 2; i++) mirror(inverseOf.b[i], tracks[i].b)
      assert.equal(inverseOf.suggested + (camp ? 50 : -50), suggested)
    }
    const seen = []
    async function status(who, t) {
      const actual = await p.evaluate(() => ({
        id: duo.id,
        t: duo.tick,
        pair: duo.reports(),
        playing: duo.playing,
        tags: [...document.querySelectorAll('.tag')].map((e) => e.textContent),
        gear: [...document.querySelectorAll('.arm')].map((e) => e.textContent),
        hp: [...document.querySelectorAll('.state')].map((e) => e.textContent),
        velocity: [...document.querySelectorAll('.velocity b')].map((e) => e.textContent),
        titles: [...document.querySelectorAll('.heading h2')].map((e) => e.textContent),
        band: document.querySelector('.legend .band').textContent,
        marks: [...document.querySelectorAll('#moments button')].map((e) => [
          e.textContent,
          +e.dataset.tick,
        ]),
      }))
      const moments = diffMoments(tracks, who)
      assert.deepEqual([actual.id, actual.t, actual.playing], [who, t, false])
      assert.equal(actual.band, moments.areas.length ? '模式或换装不同' : '模式与换装相同')
      assert.deepEqual(actual.marks, moments.entries)
      const hashes = actual.pair.map(packet)
      for (const [k, q] of tracks.entries()) {
        const b = q.tape.seek(Math.min(t, q.b.tick))
        const u = b.units[who]
        assert.deepEqual(hashes[k], packet(report(b)))
        assert.equal(actual.gear[k], gearTag(u, b.tick))
        assert.equal(actual.tags[k], personTag(u, true) + '　' + commandTag(u))
        const sameName =
          spec.entries[0].name === spec.entries[1].name && spec.details[0].id !== spec.details[1].id
        assert.equal(
          actual.titles[k],
          q.b.plans[camp].name + (sameName ? ' · ' + spec.details[k].id.slice(0, 8) : ''),
        )
        assert.equal(actual.hp[k].includes('马 '), u.mount != null)
        const v = q.people.get(who).pace[b.tick]
        assert.equal(actual.velocity[k], v == null ? '—' : v.toFixed(2))
      }
      seen.push({ who, t, hashes })
    }
    const m = diffMoments(tracks, suggested)
    if (inverseOf) {
      await status(inverseOf.id + (camp ? 50 : -50), inverseOf.tick)
      assert.equal(await p.locator('#above').getAttribute('aria-pressed'), 'true')
      await snap(tag + '-flip')
      if (label === 'imported') await sizeCheck(false, 'inverse')
      await p.selectOption('#person', String(suggested))
      await jump(m.beginning)
    }
    await status(suggested, m.beginning)
    console.log('case', tag, suggested, m.first, m.gear, m.entries)
    if (label === 'example' && !inverseOf) {
      assert(m.gear > 1)
      assert.equal(m.first, m.gear)
      await sizeCheck(false, 'custom')
      await p.click('#help')
      assert(await p.locator('#customHelp').isVisible())
      await p.keyboard.press('Escape')
      await p.click('#quality')
      await status(suggested, m.beginning)
      await p.selectOption('#speed', '4')
      await p.click('#play')
      await p.waitForFunction((n) => duo.tick > n, m.gear)
      await p.click('#play')
      const stopped = await p.evaluate(() => duo.tick)
      await p.waitForTimeout(150)
      assert.equal(await p.evaluate(() => duo.tick), stopped)
      await p.click('#prev')
      await status(suggested, Math.ceil(stopped - 1e-6) - 1)
      await p.click('#quality')
    }
    for (const [i, [text, t]] of m.entries.entries()) {
      await p.locator('#moments button').nth(i).click()
      await status(suggested, t)
      if (text === '换装分歧' || text === '终局' || text === '失马') await snap(tag + '-' + t)
    }
    for (let k = 0; k < 6; k++) {
      const who = tracks[0].b.units.find((v) => v.k === k && v.team === camp).id
      const t = k === 5 ? m.cutoff : Math.max(1, Math.min(225 + k * 31, m.cutoff))
      await jump(t)
      await p.selectOption('#person', String(who))
      await status(who, t)
    }
    const sample = diffMoments(tracks, suggested)
    await p.selectOption('#person', String(suggested))
    const hurt = sample.list.find((e) => e.type === 'hurt') ?? sample.list[0]
    if (hurt) {
      await p.selectOption('#events', { index: sample.list.indexOf(hurt) + 1 })
      await status(suggested, hurt.at)
    }
    await jump(0)
    await status(suggested, 0)
    for (const [k, id] of ['#exportA', '#export'].entries()) {
      const strategy = await download(p.locator(id))
      assert.deepEqual(strategy, spec.entries[k])
      const saved = await download(p.locator('.save').nth(k))
      assert.equal(saved.version, 10)
      assert.deepEqual(packet(report(restore(saved).b)), expected[k])
      if (label === 'imported' && !camp) {
        const suffix = k ? 'B' : 'A'
        writeFileSync(dir + 'export-' + suffix + '.json', JSON.stringify(strategy))
        writeFileSync(dir + 'replay-' + suffix + '.json', JSON.stringify(saved))
      }
    }
    if (label === 'same') assert.deepEqual(expected[0], expected[1])
    if (label === 'imported') {
      await p.reload()
      await ready()
      await status(suggested, m.beginning)
      await p.click('#try')
      await p.waitForFunction(() => window.game)
      const initial = await p.evaluate(() => game.report())
      assert.deepEqual(packet(initial), packet(report(make(true))))
      await snap('launch-' + tag)
      await p.locator('#rates').getByRole('button', { name: '4×', exact: true }).click()
      assert.equal(await p.textContent('#rates button.on'), '4×')
      await p.click('#play')
      await p.waitForFunction(() => game.battle.result, null, { timeout: 90000 })
      assert.deepEqual(packet(await p.evaluate(() => game.report())), expected[1])
      await p.goBack()
      await ready()
      assert.deepEqual((await p.evaluate(() => duo.final())).map(packet), expected)
    }
    const summary = tracks.map((q) => ({ tick: q.b.tick, result: q.b.result, events: q.b.events.length }))
    checks.push({
      label,
      camp,
      input,
      suggested,
      expected,
      seen,
      summary,
      mirrorStatus,
      costs: spec.details.map((x) => x.cost),
    })
    if (!inverseOf) {
      const id = tracks[0].b.units.find((v) => v.k === 5 && v.team === camp).id
      await p.selectOption('#person', String(id))
      const tick = m.gear || 200
      await jump(tick)
      await p.click('#above')
      await status(id, tick)
      await p.click('#flip')
      await check(label, { ...input, camp: 1 - camp }, { id, tick, suggested, b: tracks.map((q) => q.b) })
    }
  }

  await p.goto(url + 'wheel.html#compare')
  await p.waitForSelector('#setup[open]')
  await p.waitForSelector(submit + ':enabled')
  await sizeCheck(true, 'editor')
  await p.click(submit)
  await check('example', config)
  await p.click('#edit')
  assert.equal(await p.textContent('[data-side="0"] h3'), '苍羽 A')
  assert.equal(await p.textContent('[data-side="2"] h3'), '赤旌 · 固定对手')
  await p.selectOption('#resetSetup', 'default')
  await p.waitForSelector(submit + ':enabled')
  assert.equal(await p.textContent('[data-side="0"] h3'), '赤旌 A')
  await p.selectOption('select[name=side0]', '9')
  await p.selectOption('select[name=roster]', 'line')
  await p.fill('[name=seed]', '4294967295')
  await p.click('#copy')
  await p.waitForFunction(() => document.querySelector('#status').textContent.includes('规则相同'))
  await p.click(submit)
  await check('same', same)
  await p.click('#edit')
  assert.equal(await p.textContent('[data-side="0"] h3'), '苍羽 A')
  for (const [n, content] of [
    ['JSON', 'not-json'],
    [
      'UTF-8',
      Buffer.concat([
        Buffer.from('{"name":"'),
        Buffer.from([255]),
        Buffer.from('","rules":[{"group":"*","mode":"attack"}]}'),
      ]),
    ],
    [
      '预算',
      JSON.stringify({
        name: '开销',
        rules: [{ group: '*', mode: 'attack', score: ['+', ['pace',0,0,1,0], ['+', ['pace',0,0,1,0], ['pace',0,0,1,0]]] }],
      }),
    ],
    ['控制字符', JSON.stringify({ ...plans[1], name: '红\u202e蓝' })],
    ['128 KiB', ' '.repeat(131073)],
    [
      '拒绝',
      JSON.stringify({ name: '拒绝', rules: [{ group: '*', mode: 'attack', if: ['>', 'it.horse', 0] }] }),
    ],
    ['拒绝', JSON.stringify({ ...plans[0], hidden: 1 })],
  ]) {
    await p.setInputFiles('#planFile1', {
      name: 'bad.json',
      mimeType: 'application/json',
      buffer: Buffer.from(content),
    })
    await p.waitForFunction(
      () =>
        document.querySelector('#status').dataset.error === 'true' &&
        !document.querySelector('#copy').disabled,
    )
    assert(await p.locator(submit).isDisabled())
    assert.equal(await p.locator('[name=side1]').getAttribute('aria-invalid'), 'true')
    const error = await p.textContent('#status')
    if (n !== '拒绝') assert(error.includes(n))
    rejects.push(error)
    await p.selectOption('[name=side1]', '1')
    await p.waitForSelector(submit + ':enabled')
    assert.equal(await p.locator('[name=side1]').getAttribute('aria-invalid'), null)
  }
  await p.selectOption('[name=roster]', 'mounted')
  await p.selectOption('[name=slopes]', '1')
  await p.fill('[name=seed]', '0')
  await p.selectOption('select[name=rider1]', 'preferSidearm')
  for (const [i, f] of ['mount-plan', 'wheel-plan', 'bow-plan'].entries()) {
    await p.setInputFiles('#planFile' + i, f + '.json')
    await p.waitForSelector(submit + ':enabled')
  }
  assert.equal(await p.inputValue('select[name=rider1]'), '')
  await snap('imports')
  await p.click(submit)
  await check('imported', { ...uploaded, camp: 1 })
  await p.selectOption('#example', 'break')
  await p.waitForFunction(() => duo.ready && duo.slug === 'break')
  assert.equal(await p.locator('#person option').count(), 7)
  assert.equal(await p.locator('#exportA').isVisible(), false)
  await p.selectOption('#example', 'compare')
  await ready()
  assert.deepEqual((await p.evaluate(() => duo.final())).map(packet), checks.at(-1).expected)
  // Identical display names are allowed in a sandbox. Check the rule ids so
  // the user can tell the different versions apart in both colors.
  const twin = {
    ...config,
    seed: 901,
    field: 'mixed',
    slopes: true,
    entries: [plans[1], { ...plans[0], name: plans[1].name }, plans[2]],
    prefs: [{}, {}],
  }
  await p.click('#edit')
  await p.selectOption('#resetSetup', 'default')
  await p.waitForSelector(submit + ':enabled')
  await p.selectOption('[name=side0]', '1')
  await p.selectOption('[name=side2]', '2')
  await p.selectOption('[name=roster]', twin.field)
  await p.selectOption('[name=slopes]', '1')
  await p.fill('[name=seed]', String(twin.seed))
  const sameNameFile = Buffer.from(JSON.stringify(twin.entries[1]))
  const padded = Buffer.concat([sameNameFile, Buffer.alloc(131072 - sameNameFile.length, 32)])
  for (let i = 0; i < 2; i++) {
    await p.setInputFiles('#planFile1', {
      name: 'exact.json',
      mimeType: 'application/json',
      buffer: padded,
    })
    await p.waitForSelector(submit + ':enabled')
    await p.waitForFunction(() => document.querySelector('#status').textContent.includes('同名'))
  }
  await p.click(submit)
  await check('names', twin)
  const out = { edge: browser.version(), checks, sizes, rejects, errors }
  writeFileSync(dir + 'web.json', JSON.stringify(out, null, 2) + '\n')
  assert.deepEqual(errors, [])
  for (const r of sizes) {
    assert(!r.dx && !r.dy && !r.dialogX && !r.clips.length, 'layout ' + r.width + JSON.stringify(r))
    if (r.open && (r.height >= 720 || r.width >= 660)) assert(!r.dialogY, 'scroll ' + r.width)
  }
  console.log(
    'PASS 4 scenarios in both colors, 16 exports per type, 7 rejected files,',
    checks.reduce((n, c) => n + c.seen.length, 0),
    'paired snapshots, 33 layouts, red + blue trials, reload and switch back',
  )
} catch (e) {
  if (p && !p.isClosed()) {
    console.log(
      errors,
      await p.evaluate(() => [
        location.hash,
        document.querySelector('#loading p')?.textContent,
        document.querySelector('#status')?.textContent,
      ]),
    )
    await p.screenshot({ path: dir + 'problem.jpg', quality: 90 })
  }
  throw e
} finally {
  await browser?.close()
  host.close()
}
