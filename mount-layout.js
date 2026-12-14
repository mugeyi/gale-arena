// Exercise live side panels and the widest three-way counts with no change
// to the battle. The worst-case fixture only edits a copy of the roster UI.
import { chromium } from 'playwright'
import { once } from 'node:events'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { serve } from './server.js'
const folder = 'mounts-v24/control/'
const test = process.argv.includes('--view')
const server = serve(0)
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port + '/'
const errors = [],
  rows = []
let browser
try {
  browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  let old = false
  await page.route(url + '**', (r) => {
    const f = r.request().url().slice(url.length)
    if (old && ['riding.css', 'mount-ui.js', 'main.js', 'world.js'].includes(f))
      return r.fulfill({
        body: readFileSync(folder + 'before-rows/' + f),
        contentType: (f.endsWith('css') ? 'text/css' : 'text/javascript') + ';charset=utf-8',
      })
    return r.continue()
  })
  for (old of [true, false]) {
    await page.goto(url + '?version=' + (old ? 'prior' : 'new'))
    await page.waitForFunction(() => window.game)
    const run = await page.evaluate(async () => {
      const { riderRow } = await import('./mount-ui.js')
      const aside = document.querySelector('aside.red')
      const other = document.querySelector('aside.blue')
      const list = [...other.querySelectorAll('button')]
      const sample = Array.from({ length: 49 }, (_, i) => ({
        mounted: i < 17,
        fall: i < 17 ? 0 : 11,
        up: i >= 33 ? 45 : 0,
        dead: 0,
      }))
      // Test 17 mounted, 16 standing up, 16 on foot, 33 swords drawn.
      const target = list[5],
        word = target.querySelector('span')
      target.querySelector('b').innerHTML = '49<i> / 49</i>'
      word.classList.add('drawn')
      word.dataset.drawn = '剑33'
      riderRow(target, game.battle, sample, 1, 4)
      const chief = list[0]
      const lead = { ...game.battle.units.at(-1), fall: 10, up: 0, dead: 0, stand: 48 }
      const fake = { tick: 10, mounts: [...game.battle.mounts] }
      fake.mounts[lead.mount] = { ...fake.mounts[lead.mount], dead: 10, hp: 0 }
      riderRow(chief, fake, [lead], 1, 5)
      return [aside.querySelectorAll('.mountLine').length, target.title, chief.title]
    })
    assert.equal(run[0], 3)
    assert.match(run[1], /骑乘 17.*起身 16.*步行 16/)
    assert.match(run[2], /1.90 s/)
    for (const [width, height] of [
      [1920, 1080],
      [1536, 864],
      [1366, 768],
      [1280, 720],
      [1110, 615],
      [1100, 700],
      [1024, 600],
      [960, 540],
      [844, 390],
      [780, 420],
      [720, 405],
      [640, 360],
    ]) {
      await page.setViewportSize({ width, height })
      const data = await page.evaluate(async () => {
        await document.fonts.ready
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const all = (s) => [...document.querySelectorAll(s)]
        const box = (n) => n.getBoundingClientRect()
        const rect = (el) => {
          const r = document.createRange()
          r.selectNodeContents(el)
          return r.getBoundingClientRect()
        }
        const round = (n) => +n.toFixed(1)
        const right = (el) => Math.max(rect(el).right, box(el).right)
        const { ground } = await import('./sim.js')
        const inspect = (aside, side) => {
          const b = box(aside),
            lines = [...aside.querySelectorAll('.mountLine')]
          const stats = lines.map((el) => {
            const children = [...el.children],
              button = box(el.closest('button'))
            const max = right(el),
              gaps = children.slice(1).map((v, i) => box(v).left - right(children[i]))
            return {
              edge: round(b.right - max),
              inset: round(button.right - max),
              gap: gaps.length ? round(Math.min(...gaps)) : null,
              overflow: Math.max(0, el.scrollWidth - el.clientWidth),
            }
          })
          const list = [...aside.querySelectorAll('button')]
          const countGap = Math.min(
            ...list.map((el) => box(el.querySelector('b')).left - right(el.querySelector('span'))),
          )
          const textOverflow = Math.max(...list.map((el) => el.scrollWidth - el.clientWidth))
          const badge = Math.max(
            ...list.map(
              (el) => el.querySelector('span').scrollWidth - el.querySelector('span').clientWidth,
            ),
          )
          return {
            lines: stats,
            commanderGap: round(
              Math.min(
                ...game.battle.units
                  .filter((u) => u.k === 5 && side === u.team)
                  .flatMap((u) =>
                    [0, 3.8].map((h) => {
                      const projected = game.view.camera.position
                        .clone()
                        .set(u.x, ground(u.x, u.z) + h, u.z)
                        .project(game.view.camera)
                      const cx = (1 + projected.x) * innerWidth * 0.5
                      return side ? b.left - cx : cx - b.right
                    }),
                  ),
              ),
            ),
            countGap: round(countGap),
            textOverflow,
            badge,
            clearBottom: round(box(document.querySelector('footer')).top - b.bottom),
            gapHeader: round(b.top - box(document.querySelector('header')).bottom),
          }
        }
        return all('aside').map(inspect)
      })
      console.log(
        old ? 'prior' : 'live',
        width,
        height,
        ...data.map((row) =>
          [
            Math.min(...row.lines.map((r) => r.edge)),
            row.textOverflow,
            row.badge,
            row.countGap,
            row.commanderGap,
            row.clearBottom,
          ].join('/'),
        ),
      )
      rows.push({ old, width, height, data })
      if ([1920, 1100, 844, 640].includes(width))
        await page.screenshot({ path: folder + 'bars-' + (old ? 'old-' : 'live-') + width + '.png' })
    }
  }
  assert.deepEqual(errors, [])
  writeFileSync(
    folder + 'bars.json',
    JSON.stringify({ edge: browser.version(), rows, errors }, null, 2) + '\n',
  )
  if (!test)
    for (const entry of rows.filter((r) => !r.old))
      for (const row of entry.data) {
        const label = entry.width + ' ' + JSON.stringify(row)
        for (const line of row.lines) {
          assert(line.edge >= 3 && line.overflow <= 1 && line.inset >= -1, label)
          assert(line.gap === null || line.gap >= 1, label)
        }
        assert(row.textOverflow <= 1 && row.badge <= 1 && row.countGap >= 1, label)
        assert(row.clearBottom >= 0 && row.gapHeader >= 0 && row.commanderGap >= 5, label)
      }
  console.log(
    test ? 'REVIEW' : 'PASS',
    'sidebar, three values, count badge and commander recovery',
    rows.length,
  )
} finally {
  await browser?.close()
  server.close()
}
