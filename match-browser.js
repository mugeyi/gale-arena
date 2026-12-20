// Use the actual JSON bytes downloaded by compare-browser.js in a new browser.
import { chromium } from 'playwright'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { serve } from './server.js'
import { plans, presets } from './orders.js'
import { init, finish, report } from './sim.js'
import { inspectPlan, mirror } from './arena.js'
import { restore } from './replay.js'
import { tabKey } from './compare-setup.js'
const dir = 'mounts-v24/compare/'
const file = (n) => dir + n + '.json'
const read = (n) => JSON.parse(readFileSync(file(n)))
const sha = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const stamp = (s) => ({ state: sha(s), events: sha(s.events) })
const [a, b] = ['export-A', 'export-B'].map(read)
const info = await Promise.all([a, b].map(inspectPlan))
const roster = presets.mounted
const create = (i) => init(0, i ? b : a, i ? a : b, roster, roster, false, false, true, true, true)
const local = [finish(create(0)), finish(create(1))]
mirror(local[0], local[1])
const host = serve(0)
await once(host, 'listening')
const url = 'http://127.0.0.1:' + host.address().port + '/'
const sizes = [],
  resultSizes = [],
  denials = [],
  matches = [],
  archives = [],
  errors = [],
  missing = []
let browser, p
try {
  browser = await chromium.launch({
    channel: 'msedge',
    args: ['--enable-gpu', '--use-angle=d3d11'],
  })
  p = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  p.setDefaultTimeout(90000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  p.on('request', (r) => {
    if (
      !r.url().startsWith(url) &&
      !r.url().startsWith('blob:' + url) &&
      !r.url().startsWith('data:')
    )
      errors.push(r.url())
  })
  const modal = p.locator('#panel')
  const image = async (name) => {
    await modal.screenshot({ path: dir + 'match-' + name + '.jpg', quality: 92 })
  }
  const open = async () => {
    await p.click('#settings')
    await p.waitForSelector('#panel #identity1:not(:empty)')
  }
  const verify = async (s) =>
    assert.deepEqual(stamp(await p.evaluate(() => game.report())), stamp(s))
  const select = (s, x) => p.selectOption(s, String(x))
  const input = (s, x) => p.fill(s, String(x))
  const value = (s) => p.inputValue(s)
  const apply = async () => {
    await p.click('#panel .primary')
    await modal.waitFor({ state: 'hidden' })
  }
  const upload = async (content, side = 0) => {
    if (!(await p.locator('#fileTeam').isDisabled())) await select('#fileTeam', side)
    const options =
      typeof content === 'string'
        ? file(content)
        : {
            name: 'input.json',
            mimeType: 'application/json',
            buffer: Buffer.isBuffer(content) ? content : Buffer.from(JSON.stringify(content)),
          }
    await p.setInputFiles('#file', options)
    await p.waitForSelector('#browse:enabled')
  }
  const snapshots = async () =>
    p.evaluate(() =>
      [...document.querySelectorAll('#draft input,#draft select')].map((e) => e.value),
    )
  const unchanged = async () => {
    await verify(start)
    assert.equal(await p.locator('aside.red select option').count(), plans.length)
  }
  await p.goto(url)
  await p.waitForFunction(() => window.game)
  const start = await p.evaluate(() => game.report())
  // Check both sides of the response breakpoints. A hidden link is a failure
  // even when all remaining buttons happen to pass a hit test.
  const navigation = []
  for (const width of [
    320, 360, 390, 629, 630, 667, 760, 761, 800, 801, 844, 915, 916, 960, 1024, 1030, 1031, 1100,
    1101, 1152, 1250, 1251, 1366, 1440, 1920,
  ]) {
    const height = width < 630 ? 780 : width <= 1024 ? 450 : 768
    await p.setViewportSize({ width, height })
    const check = await p.evaluate(() => {
      const link = document.querySelector('#duo')
      const rect = (selector) => document.querySelector(selector).getBoundingClientRect()
      const overlaps = (a, b) =>
        Math.min(a.right, b.right) > Math.max(a.left, b.left) &&
        Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top)
      const a = rect('#duo'),
        b = rect('nav'),
        score = rect('#score')
      const reachable = link.contains(
        document.elementFromPoint(a.x + a.width / 2, a.y + a.height / 2),
      )
      return {
        reachable: reachable && link.getAttribute('href') === 'wheel.html',
        overlap: overlaps(a, b) || overlaps(score, a) || overlaps(score, b),
      }
    })
    assert(
      check.reachable && !check.overlap,
      'Entry layout at ' + width + ': ' + JSON.stringify(check),
    )
    if ([630, 801, 1024].includes(width))
      await p.screenshot({ path: dir + 'entry-' + width + '.jpg', quality: 94 })
    navigation.push({ width, height, ...check })
  }
  console.log('PASS', navigation.length, 'widths with comparison link and score')
  const narrow = []
  for (const [width, height] of [
    [375, 667],
    [390, 844],
  ]) {
    await p.setViewportSize({ width, height })
    await p.click('#armies')
    assert(await p.locator('aside.blue').isVisible())
    const covered = await p.evaluate(() =>
      [
        ...document.querySelectorAll(
          'header button, header a, aside select, aside button, footer button',
        ),
      ]
        .filter((e) => e.clientWidth)
        .filter((e) => {
          const box = e.getBoundingClientRect()
          return !e.contains(
            document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
          )
        })
        .map((e) => e.id || e.className || e.nodeName),
    )
    assert.deepEqual(covered, [])
    await p.click('aside.blue .chief')
    assert.equal(await p.evaluate(() => game.view.following), 99)
    assert.equal(await p.locator('#armies').getAttribute('aria-expanded'), 'false')
    await p.click('#home')
    await p.click('#inspect')
    await p.click('#armies')
    assert(await p.locator('.orders.red').isVisible())
    await p.click('#inspect')
    await p.click('#settings')
    await p.click('#cancel')
    await unchanged()
    narrow.push({ width, height, covered })
  }
  await p.setViewportSize({ width: 1366, height: 768 })
  await open()
  for (const [width, height] of [
    [1920, 1080],
    [1366, 768],
    [1152, 648],
    [1024, 640],
    [844, 390],
    [768, 540],
    [667, 375],
    [375, 667],
    [390, 844],
    [1536, 864],
  ]) {
    await p.setViewportSize({ width, height })
    await p.evaluate(() => (document.querySelector('.match-body').scrollTop = 0))
    await image('settings-' + width)
    const check = await p.evaluate(() => {
      const panel = document.querySelector('#panel'),
        scroll = panel.querySelector('.match-body')
      const box = scroll.getBoundingClientRect(),
        actions = panel.querySelector('.match-actions').getBoundingClientRect()
      const coords = [...panel.querySelectorAll('button,input,select,section,.kitPrefs')].filter(
        (e) => e.clientWidth,
      )
      return {
        dx: Math.max(
          panel.scrollWidth - panel.clientWidth,
          scroll.scrollWidth - scroll.clientWidth,
        ),
        dy: scroll.scrollHeight - scroll.clientHeight,
        kit: Math.floor(
          Math.min(
            ...[...panel.querySelectorAll('.kitPrefs select')].map(
              (e) => e.getBoundingClientRect().width,
            ),
          ),
        ),
        clipped: coords
          .filter((e) => e.getBoundingClientRect().right > panel.getBoundingClientRect().right + 1)
          .map((e) => e.id || e.className),
        overlap: box.bottom - actions.top,
        bottom: innerHeight - actions.bottom,
      }
    })
    console.log('layout', width, JSON.stringify(check))
    assert.equal(check.dx, 0)
    assert(check.overlap <= 1 && check.bottom > 0 && !check.clipped.length)
    if (width >= 390) assert(check.kit >= 110)
    if (width >= 768 && height >= 600) assert.equal(check.dy, 0)
    await p.evaluate(() => {
      const b = document.querySelector('.match-body')
      b.scrollTop = b.scrollHeight
    })
    if (check.dy) await image('upload-' + width)
    const within = await p.evaluate(() => {
      const bounds = document.querySelector('.match-body').getBoundingClientRect()
      const e = document.querySelector('#browse').getBoundingClientRect()
      return e.top >= bounds.top - 1 && e.bottom <= bounds.bottom + 1
    })
    assert(within)
    sizes.push({ width, height, ...check })
  }
  await input('#u00', 15)
  await p.click('#panel .primary')
  assert.match(await p.textContent('#err'), /50/)
  await unchanged()
  await input('#u00', 1)
  await input('#u13', 3)
  await select('#kit0', 'preferPrimary')
  await select('#kitbow1', 'preferSidearm')
  await select('#kitrider1', 'preferPrimary')
  await select('#slopes', 1)
  await input('#seed', 4294967295)
  const draft = await snapshots()
  await p.click('#swapTeams')
  assert.deepEqual(
    await Promise.all(
      ['#u10', '#u03', '#kit1', '#kitbow0', '#kitrider0', '#seed', '#slopes', '#picked1'].map(
        value,
      ),
    ),
    ['1', '3', 'preferPrimary', 'preferSidearm', 'preferPrimary', '4294967295', '1', '0'],
  )
  await p.click('#swapTeams')
  assert.deepEqual(await snapshots(), draft)
  await p.click('#copy')
  assert.equal(await value('#u00'), await value('#u10'))
  await upload('export-A', 1)
  assert.equal(await value('#kitbow1'), '')
  await p.keyboard.press('Escape')
  await modal.waitFor({ state: 'hidden' })
  await unchanged()
  await open()
  const initial = await snapshots()
  const wrong = read('replay-A')
  wrong.events.pop()
  const passive = { name: '验证', rules: [{ group: '*', mode: 'attack' }] }
  for (const [kind, bytes, re] of [
    ['encoding', Buffer.from([255]), /UTF-8/],
    ['syntax', Buffer.from('{'), /JSON/],
    ['size', Buffer.from(JSON.stringify(a) + ' '.repeat(131072)), /128 KiB/],
    ['private', { name: '越权', rules: [{ ...passive.rules[0], score: 'it.cmd' }] }, /观测/],
    [
      'cost',
      { name: '过多', rules: [{ ...passive.rules[0], score: ['+', ['pace',0,0,1,0], ['+', ['pace',0,0,1,0], ['pace',0,0,1,0]]] }] },
      /预算/,
    ],
    ['extra', { ...a, unit: 4 }, /仅接受/],
    ['name', { ...a, name: '坏\u202e名' }, /控制字符/],
    ['version', { version: 11, plans: [a, b] }, /版本/],
    ['edited', wrong, /复算不一致/],
  ]) {
    await upload(bytes, 1)
    if (kind === 'edited') {
      assert(await p.locator('#draft').evaluate((field) => field.disabled))
      assert(await p.locator('#seed').isDisabled())
      await p.click('#panel .primary')
      await p.waitForSelector('#discard:visible')
    }
    assert(await p.locator('#panel .primary').isDisabled())
    const message = await p.textContent('#err')
    assert.match(message, re)
    await unchanged()
    denials.push({ kind, message })
    if (kind === 'edited') await image('edited')
    await p.click('#discard')
    assert.deepEqual(await snapshots(), initial)
    assert(await p.locator('#panel .primary').isEnabled())
  }
  console.log(
    'PASS invalid inputs, size, budget, hidden fields, modified v10 and draft cancellation',
  )
  await upload({ ...b, name: a.name })
  await upload(a, 1)
  assert.notEqual(await value('#picked0'), await value('#picked1'))
  await p.waitForFunction(
    () =>
      document.querySelector('#identity0').textContent !==
      document.querySelector('#identity1').textContent,
  )
  await p.click('#cancel')
  await unchanged()
  await open()
  await input('#seed', 0)
  await select('#slopes', 1)
  await select('#preset', 'mounted')
  for (const n of ['A', 'B']) {
    const i = Number(n === 'B')
    await upload('export-' + n, i)
    await p.waitForFunction(
      ({ i, token }) => document.querySelector('#identity' + i).textContent === token,
      { i, token: info[i].id.slice(0, 8) },
    )
    assert.equal(await value('#kit' + i), '')
  }
  const count = await p.locator('#picked1 option').count()
  await upload('export-B', 1)
  assert.equal(await p.locator('#picked1 option').count(), count)
  assert.equal(count, plans.length + 2)
  await image('ready')
  await apply()
  await p.locator('#rates').getByRole('button', { name: '4×', exact: true }).click()
  for (let swap = 0; swap <= 1; swap++) {
    if (swap) {
      await p.click('#reset')
      await open()
      await p.click('#swapTeams')
      await image('swapped')
      await apply()
    }
    const q = local[swap],
      state = report(q)
    await verify(report(create(swap)))
    assert.deepEqual(await p.evaluate(() => game.battle.plans), q.plans)
    await p.click('#play')
    await p.waitForFunction(() => game.battle.result)
    await verify(state)
    const result = { swap, ...stamp(state), tick: q.tick, result: q.result, count: q.events.length }
    console.log(
      'PASS actual exported strategies',
      swap,
      q.tick,
      q.result.winner,
      result.state.slice(0, 12),
    )
    matches.push(result)
    if (!swap) {
      for (const { width, height } of sizes) {
        await p.setViewportSize({ width, height })
        await p.evaluate(() => (document.querySelector('#result .result-table').scrollTop = 0))
        await p.screenshot({ path: dir + 'result-' + width + '.jpg', quality: 91 })
        const shape = await p.evaluate(() => {
          const rect = (s) => document.querySelector(s).getBoundingClientRect()
          const hits = ['#stay', '#replay', '.endButtons .primary', '#reset', '#settings'].map(
            (s) => {
              const node = document.querySelector(s),
                box = rect(s)
              const current = document.elementFromPoint(
                (box.left + box.right) / 2,
                (box.top + box.bottom) / 2,
              )
              return node.contains(current)
            },
          )
          const body = document.querySelector('.result-table')
          return {
            hits,
            dx: body.scrollWidth - body.clientWidth,
            dy: body.scrollHeight - body.clientHeight,
            boundary: rect('#deck').top - rect('#result').bottom,
            buttons: rect('.endButtons').top - rect('.result-table').bottom,
            phase: rect('#phase').height,
            covered: ['#duo', 'header nav', '#score', 'aside.red', 'aside.blue'].filter((key) => {
              const q = rect(key),
                panel = rect('#result')
              return (
                q.width &&
                q.height &&
                q.top < panel.bottom &&
                q.bottom > panel.top &&
                q.left < panel.right &&
                q.right > panel.left
              )
            }),
          }
        })
        console.log('result', width, JSON.stringify(shape))
        assert(
          shape.hits.every(Boolean) && shape.boundary >= 0 && shape.buttons >= -0.5 && !shape.dx,
        )
        assert.equal(shape.phase, 0)
        assert.deepEqual(shape.covered, [])
        assert.match(await p.textContent('#result > small'), /坡地行军 · 种子 0$/)
        await p.click('#stay')
        await p.click('#showSummary', { timeout: 4000 })
        assert(await p.locator('#result').isVisible())
        await p.click('#inspect')
        assert(await p.locator('#result').isHidden())
        assert(await p.locator('#scrub').isVisible())
        await p.click('#showSummary', { timeout: 4000 })
        assert(await p.locator('#result').isVisible())
        assert(await p.locator('#review').isHidden())
        await verify(state)
        shape.summaryReturns = 2
        resultSizes.push({ width, height, ...shape })
      }
      await p.click('.mountDebrief summary')
      await p.locator('.result-table').evaluate((s) => (s.scrollTop = s.scrollHeight))
      await p.screenshot({ path: dir + 'result-open.jpg', quality: 92 })
      assert.deepEqual(
        await p.evaluate(() =>
          ['#stay', '#replay', '.endButtons .primary', '#reset'].map((q) => {
            const e = document.querySelector(q),
              r = e.getBoundingClientRect()
            return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
          }),
        ),
        [true, true, true, true],
      )
    }
    await p.keyboard.press('t')
    assert(await p.locator('#scrub').isVisible())
    assert(await p.locator('#result').isHidden())
    await p.click('#back')
    assert(await p.locator('#showSummary').isHidden())
    await p.click('#latest')
    await p.click('#showSummary')
    assert(await p.locator('#result').isVisible())
    await verify(state)
  }
  await p.click('#reset')
  assert(await p.locator('#phase').isVisible())
  for (const n of ['A', 'B']) {
    await open()
    await input('#u00', 49)
    await upload('replay-' + n)
    assert.equal(await p.textContent('#panel .primary'), '复算战报')
    assert(await p.locator('#swapTeams').isDisabled())
    await apply()
    await p.waitForSelector('#scrub')
    await p.click('#latest')
    const end = report(restore(read('replay-' + n)).b)
    await verify(end)
    archives.push({ n, ...stamp(end) })
    await p.click('#showSummary')
    assert(await p.locator('#result').isVisible())
    await p.click('#replay')
    assert.equal(await p.evaluate(() => game.battle.tick), end.tick - 100)
    await p.click('#latest')
    await verify(end)
    await p.click('#inspect')
    await p.click('#reset')
  }
  for (const value of [
    null,
    'bad JSON',
    JSON.stringify({ ...read('web').checks[0].input, camp: 2 }),
  ]) {
    await p.evaluate(
      ([key, data]) =>
        data === null ? sessionStorage.removeItem(key) : sessionStorage.setItem(key, data),
      [tabKey, value],
    )
    await p.goto(url + '#duo-compare')
    await p.reload()
    await p.waitForSelector('#panel .missingCase')
    assert.equal(await p.locator('#panel a').getAttribute('href'), './wheel.html#compare')
    await p.keyboard.press('Space')
    assert.equal(await p.evaluate(() => game.battle.tick), 0)
    await p.click('#panel button')
    await verify(start)
    missing.push(stamp(start))
  }
  const result = {
    edge: browser.version(),
    scores: info,
    sizes,
    denials,
    matches,
    archives,
    resultSizes,
    navigation,
    narrow,
    missing,
    errors,
  }
  assert.deepEqual(errors, [])
  writeFileSync(file('match-web'), JSON.stringify(result, null, 2) + '\n')
  console.log(
    'PASS 10 layouts, cancel, red/blue imports, 2 full mirrors, 2 archived trials and 3 missing or invalid sessions',
  )
} catch (e) {
  if (p) {
    console.log(
      errors,
      await p.evaluate(() => [
        location.hash,
        document.querySelector('#err')?.textContent,
        window.game?.battle.tick,
      ]),
    )
    await p.screenshot({ path: dir + 'match-problem.jpg', quality: 92 })
  }
  throw e
} finally {
  await browser?.close()
  host.close()
}
