import { limits } from './plan-limits.js'
// A spectator setup contains three ordinary plans. The opponent and both
// deployments are shared between the two calls to init. Never accept saved
// results, callbacks or extra fields as inputs to these comparisons.
import { inspectPlan, builtin } from './arena.js'
import { presets } from './orders.js'
import { kitPlan, captions } from './riding-display.js'
export const tabKey = 'gale-pass/duo/24'
export const camps = ['赤旌', '苍羽']
export const subjects = ['lance', 'bow', 'rider']
// Bookmarks contain only the starting inputs. Both sides have the same
// original plan. No global rule change, saved commands or external data.
export const samples = [
  { slug: 'kit-lance', role: 'lance', name: '枪骑 · 标准' },
  { slug: 'kit-ridge', role: 'lance', name: '枪骑 · 坡地', slopes: true },
  { slug: 'kit-bow', role: 'bow', name: '弓手 · 标准' },
  { slug: 'kit-rider', role: 'rider', name: '弓骑 · 标准' },
]
export function sampleInput(slug) {
  const sample = samples.find((s) => s.slug === slug)
  if (!sample) return null
  return {
    seed: 9817,
    field: 'standard',
    slopes: !!sample.slopes,
    entries: [builtin[1], builtin[1], builtin[1]],
    prefs: [{ [sample.role]: 'preferPrimary' }, { [sample.role]: 'preferSidearm' }],
  }
}
const exact = (obj, fields) =>
  !!obj &&
  typeof obj === 'object' &&
  !Array.isArray(obj) &&
  Object.keys(obj).every((k) => fields.includes(k))

export async function prepareComparison(data) {
  if (!exact(data, ['seed', 'slopes', 'field', 'entries', 'prefs', 'camp']))
    throw Error('无法识别对照配置')
  const { seed, field, slopes, entries, prefs, camp = 0 } = data
  if (camp !== 0 && camp !== 1) throw Error('请选择有效阵营')
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295)
    throw Error('种子必须是 0 至 4294967295 的整数')
  if (typeof field !== 'string' || !Object.hasOwn(presets, field) || typeof slopes !== 'boolean')
    throw Error('请选择编制和行军条件')
  if (!Array.isArray(entries) || entries.length !== 3 || !Array.isArray(prefs) || prefs.length !== 2)
    throw Error('必须指定两份待测策略和一份固定对手策略')
  const checked = []
  for (let i = 0; i < 3; i++) {
    try {
      const original = entries[i]
      const base = await inspectPlan(original)
      const input = i < 2 ? prefs[i] : {}
      if (
        !exact(input, subjects) ||
        Object.entries(input).some(
          ([role, value]) => typeof value !== 'string' || !Object.hasOwn(captions[role], value),
        )
      )
        throw Error('换装偏好无效')
      const plan = kitPlan(original, input)
      const info = plan === original ? base : await inspectPlan(plan)
      checked.push({ plan, info })
    } catch (e) {
      throw Error([camps[camp] + ' A', camps[camp] + ' B', camps[1 - camp]][i] + ' · ' + e.message)
    }
  }
  return {
    slug: 'compare',
    name: '自选对照',
    custom: true,
    camp,
    seed,
    field,
    slopes,
    entries: checked.map((v) => v.plan),
    details: checked.map((v) => v.info),
    input: structuredClone(data),
  }
}
export async function fromTab() {
  let source
  try {
    source = sessionStorage.getItem(tabKey)
  } catch {
    return null
  }
  if (!source || source.length > 3 * limits.bytes + 12000) return null
  try {
    return await prepareComparison(JSON.parse(source))
  } catch {
    return null
  }
}
export function keepInTab(spec) {
  try {
    sessionStorage.setItem(tabKey, JSON.stringify(spec.input))
    return true
  } catch {
    return false
  }
}
