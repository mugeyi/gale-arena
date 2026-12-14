// Recompute the entire current round robin in independent Edge contexts.
// No WebGL, command transport, cache of Node results or common rounding layer.
import { chromium } from 'playwright'
import { studyInputs, studyKey, leagueKey } from './source-inputs.js'
import { serve } from './server.js'
import { readFileSync, writeFileSync, renameSync, existsSync, unlinkSync, mkdirSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { plans } from './orders.js'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
const path = '.experiments/v24/parity.json'
const partial = path + '.partial'
const read = (f) => JSON.parse(readFileSync(f))
const jobs = plans.flatMap((_, i) => plans.slice(i).map((_, k) => [i, i + k]))
function digest(edge, source = '') {
  if (!source) return studyKey(studyInputs('ride-parity.js', ['sim.js']), edge)
  // v22 and v23 have a fixed, pre-manifest digest in their published evidence.
  const h = createHash('sha256').update(edge)
  for (const name of [
    'sim',
    'orders',
    'cavalry',
    'conditions',
    'local',
    'program',
    'terrain',
    'classic',
    'ride-parity',
  ])
    h.update(readFileSync(source + name + '.js'))
  return h.digest('hex')
}
async function run() {
  mkdirSync('.experiments/v24', { recursive: true })
  const server = serve(0)
  await once(server, 'listening')
  let browser
  try {
    browser = await chromium.launch({
      channel: 'msedge',
      args: [
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows',
      ],
    })
    const edge = browser.version()
    const fingerprint = digest(edge)
    const saved = existsSync(partial) ? read(partial) : {}
    const rows = saved.fingerprint === fingerprint ? saved.rows : []
    const queue = jobs.filter(([i, j]) => !rows.some((r) => r.i === i && r.j === j))
    const snapshot = () => ({ edge, fingerprint, rows })
    let next = 0
    let interrupted = false
    async function work() {
      const p = await browser.newPage()
      await p.route('**/review.html', (r) =>
        r.fulfill({ contentType: 'text/html', body: '<meta charset="utf-8">' }),
      )
      await p.goto('http://127.0.0.1:' + server.address().port + '/review.html')
      while (!interrupted && next < queue.length) {
        const [i, j] = queue[next++]
        const result = await p.evaluate(
          async ([i, j]) => {
            const { init, finish, report } = await import('./sim.js')
            const { plans } = await import('./orders.js')
            async function hash(value) {
              const bytes = new TextEncoder().encode(JSON.stringify(value))
              return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (v) =>
                v.toString(16).padStart(2, '0'),
              ).join('')
            }
            async function play(seed, left, right) {
              const b = finish(init(seed, plans[left], plans[right]))
              if (b.ruleset !== 63 || !b.mounts) throw Error('unexpected ruleset')
              const state = report(b)
              return { state: await hash(state), events: await hash(state.events) }
            }
            const log = []
            for (let seed = 1; seed <= 12; seed++) {
              const a = await play(seed, i, j)
              const b = i === j ? a : await play(seed, j, i)
              log.push({ seed, hashes: [a, b] })
            }
            return { i, j, log }
          },
          [i, j],
        )
        assert.equal(fingerprint, digest(edge), 'rules changed during the run')
        rows.push(result)
        writeFileSync(partial + '.new', JSON.stringify(snapshot()))
        renameSync(partial + '.new', partial)
        console.log(rows.length + '/' + jobs.length, i, j)
      }
    }
    try {
      await Promise.all(Array.from({ length: Math.min(5, availableParallelism()) }, work))
    } finally {
      interrupted = true
    }
    assert.equal(rows.length, jobs.length)
    rows.sort((a, b) => a.i - b.i || a.j - b.j)
    writeFileSync(path, JSON.stringify(snapshot(), null, 2) + '\n')
    if (existsSync(partial)) unlinkSync(partial)
  } finally {
    if (browser) await browser.close()
    server.close()
  }
}
export function checkParity(version = 24) {
  const folder = version === 22 ? 'ride-v22/' : version === 23 ? 'bows-v23/' : '.experiments/v24/'
  const { edge, fingerprint, rows } = read(folder + 'parity.json')
  assert.equal(
    fingerprint,
    digest(edge, version === 24 ? '' : 'baseline-v' + version + '/'),
    'stale browser data',
  )
  const target = folder + 'league.json'
  const saved = read(target)
  if (version === 24) assert.equal(saved.fingerprint, leagueKey(target), 'stale Node data')
  const peers = version === 24 ? saved.all : saved
  assert.equal(rows.length, jobs.length)
  assert.equal(peers.length, jobs.length)
  let matches = 0
  const differences = []
  for (const [index, [i, j]] of jobs.entries()) {
    const p = peers[index],
      b = rows[index]
    assert.deepEqual([p.i, p.j, b.i, b.j, p.version], [i, j, i, j, version])
    assert.equal(p.log.length, 12)
    assert.equal(b.log.length, 12)
    for (let k = 0; k < 12; k++) {
      const x = p.log[k],
        y = b.log[k]
      assert.deepEqual([x.seed, y.seed], [k + 1, k + 1])
      for (let dir = 0; dir <= (i === j ? 0 : 1); dir++) {
        const a = x.hashes[dir],
          z = y.hashes[dir]
        for (const key of ['state', 'events']) {
          assert.match(a[key], /^[0-9a-f]{64}$/)
          if (a[key] !== z[key]) differences.push([dir ? j : i, dir ? i : j, k + 1, key])
        }
        matches++
      }
    }
  }
  if (differences.length) console.error('first differing [red,blue,seed,field]', differences.slice(0, 12))
  assert.equal(differences.length, 0, 'cross-runtime hash mismatches')
  assert.equal(matches, plans.length ** 2 * 12)
  console.log('PASS Node vs Edge', edge, matches, 'matches; complete reports and ordered event streams')
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv.includes('--check')) await run()
  if (!process.argv.includes('--collect')) checkParity()
}
