import { chromium } from 'playwright'
import { serve } from './server.js'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { restore } from './replay.js'
import { report } from './sim.js'
const server = serve(0)
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
const prefix = 'm3-'
const { tape } = restore(JSON.parse(readFileSync('trend-901.json')))
const hash = (o) => createHash('sha256').update(JSON.stringify(o)).digest('hex')
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = [],
    frames = []
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  p.on('console', (e) => {
    if (e.type() === 'error') {
      errors.push(e.text())
      console.log(e.text().slice(0, 500))
    }
  })
  await p.goto('http://127.0.0.1:' + server.address().port)
  await p.click('#settings')
  await p.setInputFiles('#file', 'trend-901.json')
  await p.click('#panel .primary')
  await p.waitForSelector('#scrub', { timeout: 45000 })
  await p.keyboard.press('h')
  for (const shot of [
    ['valley', 0, null],
    ['captain', 0, 49, [4, 1, 3.1]],
    ['guard', 0, 13, [2.2, 0.35, 1.5]],
    ['run', 188, 36],
    ['impact', 225, 36],
    ['fall', 267, 36],
    ['pike', 327, 70],
    ['ranks', 435, 5],
    ['wide', 445, null],
    ['late', 910, null],
    ['end', 1204, null],
  ]) {
    const [name, t, id] = shot
    await p.evaluate(([name, t, id, offset]) => {
      const el = document.querySelector('#scrub')
      el.value = t
      el.dispatchEvent(new Event('input'))
      const b = game.battle,
        v = game.view
      if (id === null) v.reset()
      else {
        const u = b.units[id]
        v.focus(u, b.units)
        if (offset) {
          v.camera.position.copy(v.controls.target)
          v.camera.position.x += offset[0]
          v.camera.position.y += offset[1]
          v.camera.position.z += offset[2]
          v.controls.update()
        }
      }
    }, shot)
    await p.waitForTimeout(id === null ? 850 : 370)
    const actual = await p.evaluate(() => game.report())
    assert.equal(hash(actual), hash(report(tape.seek(t))))
    const info = await p.evaluate(() => {
      const v = game.view
      return { camera: v.camera.position.toArray(), ...v.renderer.info.render }
    })
    frames.push({ name, t, id, hash: hash(actual), ...info })
    await p.screenshot({ path: prefix + name + '.jpg', quality: 92 })
  }
  await p.evaluate(() => {
    const el = document.querySelector('#scrub')
    el.value = 188
    el.dispatchEvent(new Event('input'))
    game.view.reset()
  })
  await p.waitForTimeout(200)
  for (const [i, name] of ['追拍', '俯拍', '随行'].entries()) {
    await p.keyboard.press('v')
    await p.waitForTimeout(300)
    assert.equal(await p.textContent('#lens'), name)
    const camera = await p.evaluate(() => game.view.camera.position.toArray())
    assert(camera.every(Number.isFinite))
    await p.screenshot({ path: prefix + 'camera-' + i + '.jpg', quality: 91 })
  }
  await p.keyboard.press('h')
  await p.click('#director')
  assert(await p.evaluate(() => game.view.auto.active))
  await p.click('#lens')
  assert(!(await p.evaluate(() => game.view.auto.active)))
  await p.click('#home')
  assert.equal(await p.textContent('#lens'), '随行')
  await p.goto('http://127.0.0.1:' + server.address().port + '/m3-compare.html')
  for (const btn of await p.locator('nav button').all()) {
    await btn.click()
    const sizes = await p.evaluate(async () =>
      Promise.all(
        [...document.images].map(async (i) => {
          await i.decode()
          return i.naturalWidth
        }),
      ),
    )
    assert.deepEqual(sizes, [1280, 1280])
  }
  await p.locator('input').fill('85')
  assert.equal(await p.locator('figure').evaluate((f) => f.style.getPropertyValue('--edge')), '85%')
  assert.deepEqual(errors, [])
  writeFileSync(prefix + 'shots.json', JSON.stringify({ edge: browser.version(), frames, errors }, null, 2))
  console.log('PASS', frames.length, 'replay frames')
} finally {
  await browser.close()
  server.close()
}
