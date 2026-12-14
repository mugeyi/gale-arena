// Four editable starts through direct links and the actual editor. Compare
// both colors against the original matched trials without loading a result
// into either game.
import { chromium } from 'playwright'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { serve } from './server.js'
import { samples } from './compare-setup.js'
import { roles } from './orders.js'
const dir = 'mounts-v24/compare/'
const prior = JSON.parse(readFileSync('mounts-v24/balance.json')).rows
const digest = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const stamp = (s) => ({ state: digest(s), events: digest(s.events), count: s.events.length })
const host = serve(0)
await once(host, 'listening')
const root = 'http://127.0.0.1:' + host.address().port + '/'
const rows = [],
  errors = []
let browser, p
try {
  browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11'] })
  for (const { slug, role, slopes = false } of samples) {
    const expected = ['preferPrimary', 'preferSidearm'].map((v) =>
      prior.find(
        (t) =>
          t.k === roles.indexOf(role) &&
          t.variant === v &&
          t.i === 1 &&
          t.seed === 9817 &&
          t.field === 'standard' &&
          t.slopes === slopes,
      ),
    )
    p = await browser.newPage({ viewport: { width: 1366, height: 768 } })
    p.setDefaultTimeout(90000)
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    const snap = async (name) => {
      await p.screenshot({ path: dir + slug + '-' + name + '.jpg', quality: 92 })
    }
    const ready = async (camp) => {
      await p.waitForFunction(
        (i) =>
          window.duo?.ready &&
          duo.slug === 'compare' &&
          duo.camp === i &&
          !document.querySelector('#setup').open,
        camp,
      )
      const r = await p.evaluate(() => duo.final())
      assert.deepEqual(
        r.map(stamp),
        expected.map((x) => x.hashes[camp]),
      )
      return r
    }
    await p.goto(root + 'wheel.html#' + slug)
    const camps = []
    for (const camp of [0, 1]) {
      if (camp) await p.click('#flip')
      const result = await ready(camp)
      const who = await p.evaluate(() => duo.id)
      const position = await p.evaluate(() => duo.tick)
      if (camp) {
        assert.equal(who, camps[0].who + 50)
        assert.equal(position, camps[0].gear)
        assert.equal(await p.locator('#field').getAttribute('data-mirror'), '两场对称')
      }
      const button = p.locator('#moments button').filter({ hasText: '换装分歧' })
      const gear = +(await button.getAttribute('data-tick'))
      await button.click()
      assert.equal(await p.evaluate(() => duo.tick), gear)
      const text = await p.locator('.arm').allTextContents()
      assert.notEqual(text[0].split(' · ')[0], text[1].split(' · ')[0])
      const titles = await p.locator('.heading h2').allTextContents()
      const detail = await p.locator('.record .event').allTextContents()
      await snap(camp ? 'reverse' : 'compare')
      const record = {
        who,
        gear,
        titles,
        text,
        detail,
        tick: result.map((r) => r.tick),
        winners: result.map((r) => r.result.winner),
        final: result.map(stamp),
      }
      if (!camp) {
        await p.click('#edit')
        await p.selectOption('#resetSetup', slug)
        await p.waitForSelector('#comparison button[type=submit]:enabled')
        assert.equal(await p.inputValue('[name=seed]'), '9817')
        assert.equal(await p.inputValue('[name=slopes]'), String(+slopes))
        assert.equal(await p.inputValue('[name=roster]'), 'standard')
        for (let i = 0; i < 3; i++) assert.equal(await p.inputValue('[name=side' + i + ']'), '1')
        assert.equal(await p.inputValue('[name=' + role + '0]'), 'preferPrimary')
        assert.equal(await p.inputValue('[name=' + role + '1]'), 'preferSidearm')
        await snap('form')
        await p.click('#comparison [type=submit]')
      } else await p.reload()
      record.reloaded = (await ready(camp)).map(stamp)
      await p.locator('#moments button').filter({ hasText: '终局' }).click()
      const notices = await p.locator('.end').allTextContents()
      for (let k = 0; k < 2; k++)
        assert(notices[k].includes(result[k].result.winner ? '苍羽胜' : '赤旌胜'))
      if (!camp) await snap('ends')
      await button.click()
      camps.push(record)
      console.log('PASS', slug, camp, who, gear, record.winners, record.tick)
    }
    rows.push({ slug, camps })
    await p.close()
  }
  assert.deepEqual(errors, [])
  writeFileSync(
    dir + 'kit-web.json',
    JSON.stringify({ edge: browser.version(), rows, errors }, null, 2) + '\n',
  )
  console.log(
    'PASS all four bookmarks, same inputs through editor, mirror, reload and final state/event hashes',
  )
} catch (e) {
  if (p && !p.isClosed()) {
    console.log(errors)
    await p.screenshot({ path: dir + 'kit-error.jpg', quality: 91 })
  }
  throw e
} finally {
  await browser?.close()
  host.close()
}
