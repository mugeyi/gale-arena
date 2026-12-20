// Single source of admission limits for the simulator, importers and author tools.
const standard = Object.freeze({
  bytes: 128 * 1024,
  rules: 128,
  assignments: 128,
  registers: 64,
  unitRegisters: 16,
  unitAssignments: 64,
  depth: 32,
  budget: 262144,
})
export const plannerLimits = Object.freeze({
  ...standard,
  bytes: 512 * 1024,
  rules: 512,
  assignments: 512,
  unitAssignments: 256,
  depth: 48,
  budget: 1048576,
  cells: 8192,
  nesting: 16,
})
// New limits are explicit. Size alone must never promote an older document.
export const limits = Object.freeze({
  ...plannerLimits,
  bytes: 2 * 1024 * 1024,
  rules: 2048,
  budget: 2097152,
  cells: 32768,
})
export const sourceBytes = 4 * 1024 * 1024
export const cupBytes = 64 * 1024 * 1024
export const profile = (plan) =>
  plan?.planner === undefined
    ? standard
    : plan.planner?.capacity === 'expanded'
      ? limits
      : plannerLimits
export const previous = Object.freeze({
  bytes: 32 * 1024,
  rules: 32,
  assignments: 32,
  registers: 16,
  depth: 14,
  budget: 65536,
})
export const sizeError = '策略文件超限，普通策略 128 KiB，普通 planner 512 KiB，expanded 2 MiB'
export const planBytes = (p) => new TextEncoder().encode(JSON.stringify(p)).length
// Preserve the original detached column numbers in every short plan.
export const columnStride = (p) =>
  p.rules.length <= previous.rules
    ? previous.rules
    : p.rules.length <= standard.rules
      ? standard.rules
      : p.rules.length <= plannerLimits.rules
        ? plannerLimits.rules
        : limits.rules
export const isRegister = (name) =>
  typeof name === 'string' &&
  /^m(?:0|[1-9][0-9]?)$/.test(name) &&
  Number(name.slice(1)) < limits.registers

export const isUnitRegister = (name) =>
  typeof name === 'string' && /^u(?:0|[1-9]|1[0-5])$/.test(name)
export const isTag = (s) => typeof s === 'string' && /^[\p{L}_][\p{L}\p{N}_]{0,31}$/u.test(s)
export const formationFields = ['cols', 'gap']
export const personalFields = ['range', 'ignore', 'leash', 'targetLimit']
