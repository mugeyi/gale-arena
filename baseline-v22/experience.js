import { chromium } from 'playwright'
import { serve } from './server.js'
import assert from 'node:assert/strict'
import { finish, init, report } from './sim.js'
import { archive } from './replay.js'
const browser = await chromium.launch({
  channel: 'msedge',
  headless: true,
  args: ['--enable-gpu', '--use-angle=d3d11'],
})
const server = serve(0)
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  // Meter only our own generated digital output before the browser's speaker output.
  await p.addInitScript(() => {
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (dest, ...args) {
      if (dest === this.context.destination) {
        const meter = this.context.createAnalyser()
        connect.call(this, meter)
        window.peak = () => {
          let buf = new Float32Array(meter.fftSize)
          meter.getFloatTimeDomainData(buf)
          return Math.max(...buf.map(Math.abs))
        }
      }
      return connect.call(this, dest, ...args)
    }
  })
  await p.goto('http://127.0.0.1:' + server.address().port)
  const expected = finish(init(17))
  await p.click('#settings')
  await p.setInputFiles('#file', {
    name: 'sample.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(archive(expected))),
  })
  await p.click('#panel .primary')
  await p.waitForSelector('#review:not([hidden]) #scrub')
  await p.click('#inspect')
  await p.click('#sound')
  await p.click('#director')
  await p.click('#play')
  await p.waitForFunction(() => game.audio.voices >= 8 && peak() > 0.001)
  console.log('Audio signal', await p.evaluate(() => [game.audio.voices, peak()]))
  await p.keyboard.press('Space')
  await p.waitForTimeout(500)
  assert(await p.evaluate(() => !game.audio.audible && peak() < 0.0001))
  await p.keyboard.press('m')
  await p.mouse.move(720, 450)
  await p.mouse.down()
  await p.mouse.move(760, 445)
  await p.mouse.up()
  assert.equal(await p.evaluate(() => game.view.auto.active), false)
  await p.keyboard.press('t')
  await p.locator('#scrub').evaluate((el) => {
    el.value = el.max - 10
    el.dispatchEvent(new Event('input'))
  })
  await p.click('#inspect')
  await p.click('#play')
  await p.waitForSelector('#result:not([hidden])')
  assert.deepEqual(await p.evaluate(() => game.report()), report(expected))
  await p.screenshot({ path: 'debrief.jpg', quality: 90 })
  await p.locator('.turns button').last().click()
  assert(await p.evaluate(() => !game.battle.result && game.battle.tick > 0))
  assert.deepEqual(errors, [])
  console.log('PASS audio signal, pause, manual override, full state, review link')
} finally {
  await browser.close()
  server.close()
}
