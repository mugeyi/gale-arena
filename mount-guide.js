import { chromium } from 'playwright'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { serve } from './server.js'
import { once } from 'node:events'
const server = serve(0)
await once(server, 'listening')
const root = 'http://127.0.0.1:' + server.address().port + '/'
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
const errors = [],
  rows = []
try {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } })
  context.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)))
  const p = await context.newPage()
  await p.goto(root)
  await p.waitForFunction(() => !!window.game)
  await p.click('#help')
  const links = await p.locator('dialog a').evaluateAll((els) => els.map((e) => e.href))
  assert.equal(links.length, 17)
  assert(links.includes(root + 'wheel.html'))
  const plays = {
    '#ride': [91, 76],
    '#again': [39, 211],
    '#bow': [26, 355],
    '#rider': [43, 246],
    '#unseat': [86, 141],
    '#interrupt': [38, 742],
    '#shortbow': [43, 706],
    '#captain': [99, 868],
  }
  for (const id of [
    'moves.html#unseat',
    'moves.html#groundbow',
    'moves.html#loose',
    'moves.html#charge',
    'moves.html#bow-cut',
    'moves.html#rider-cut',
    ...Object.keys(plays),
  ]) {
    assert(links.includes(root + id))
    const action = p.locator('dialog a').nth(links.indexOf(root + id))
    if (!(await action.isVisible())) await p.click('summary:has-text("往期战例")')
    const [q] = await Promise.all([context.waitForEvent('page'), action.click()])
    await q.waitForLoadState()
    assert.equal(q.url(), root + id)
    if (id === 'moves.html#charge') {
      await q.getByRole('button', { name: '持平', exact: true }).click({ timeout: 30000 })
      await q.waitForFunction(() => document.body.innerText.includes('32.4'))
      assert((await q.locator('body').innerText()).includes('6.78'))
      await q.screenshot({ path: 'mounts-v24/menu-charge.jpg', quality: 90 })
    } else if (id.startsWith('moves.html')) {
      await q.locator('#impact').click()
      const expected = /rider|groundbow|loose/.test(id)
        ? '弓骑兵'
        : id.includes('unseat')
          ? '枪骑兵'
          : '弓手'
      assert((await q.textContent('#versus')).includes(expected))
      assert.equal(
        await q.textContent('#target'),
        { 'moves.html#unseat': '步战命中', 'moves.html#groundbow': '步射', 'moves.html#loose': '离场' }[
          id
        ] ?? '接触',
      )
      await q.screenshot({ path: 'mounts-v24/menu-' + id.split('#')[1] + '.jpg', quality: 90 })
    } else {
      await q.waitForSelector('#member', { timeout: 50000 })
      const who = await q.inputValue('#member')
      assert.equal(+who, plays[id][0])
      const tick = await q.evaluate(() => game.report().tick)
      assert.equal(tick, plays[id][1])
      console.log(who, tick)
      await q.screenshot({ path: 'mounts-v24/menu-' + id.slice(1) + '-' + who + '.jpg', quality: 89 })
    }
    rows.push({
      url: id,
      overflow: await q.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    })
    await q.close()
  }
  // After opening a demo the active element is the link that was just clicked.
  // Check both escape and the initial focus on a newly opened guide.
  await p.bringToFront()
  await p.keyboard.press('Escape')
  await p.waitForSelector('#panel', { state: 'hidden' })
  await p.click('#help')
  const sizes = []
  for (const [width, height] of [
    [1366, 768],
    [1280, 720],
    [1920, 1080],
    [1024, 600],
    [390, 844],
    [320, 570],
    [844, 390],
  ]) {
    await p.setViewportSize({ width, height })
    await p.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    )
    const info = await p.evaluate(() => {
      const g = document.querySelector('#panel'),
        rect = (el) => {
          const r = el.getBoundingClientRect()
          return { x: r.x, y: r.y, r: r.right, b: r.bottom }
        }
      return {
        scroll: g.scrollHeight - g.clientHeight,
        horizontal: g.scrollWidth - g.clientWidth,
        exit: rect(g.querySelector('button')),
        link: rect(g.querySelector('.guideRides a:last-child')),
      }
    })
    assert.equal(
      await p.evaluate(() => document.activeElement === document.querySelector('.guideTop button')),
      true,
    )
    assert(info.horizontal === 0)
    assert(info.exit.y > 0 && info.exit.b <= height)
    console.log(width, height, info)
    assert(info.link.b <= height)
    if (width >= 1024 && height >= 600) assert.equal(info.scroll, 0)
    const name = width === 1366 ? 'help' : 'help-' + width
    await p.screenshot({ path: 'mounts-v24/menu-' + name + '.jpg', quality: 90 })
    await p.click('.fieldGuide details:not(.pastClips) summary')
    await p.click('.fieldGuide details.pastClips summary')
    await p.evaluate(() => {
      const g = document.querySelector('#panel')
      g.scrollTop = g.scrollHeight
    })
    const visible = await p.locator('#panel button').evaluate((el) => {
      const r = el.getBoundingClientRect()
      return (
        r.top > 0 && r.bottom <= innerHeight && document.elementFromPoint(r.left + 10, r.top + 10) === el
      )
    })
    assert(visible)
    await p.click('#panel button')
    await p.waitForSelector('#panel', { state: 'hidden' })
    await p.click('#help')
    sizes.push({ width, height, info, visible })
    console.log(width, height, info.scroll)
  }
  assert.deepEqual(errors, [])
  writeFileSync(
    'mounts-v24/menu.json',
    JSON.stringify(
      {
        edge: browser.version(),
        links: links.map((link) => link.slice(root.length)),
        rows,
        sizes,
        errors,
      },
      null,
      2,
    ),
  )
  assert(rows.every((r) => !r.overflow))
  console.log('PASS real menu entry points, keyboard focus and small window exits')
} finally {
  await browser.close()
  server.close()
}
