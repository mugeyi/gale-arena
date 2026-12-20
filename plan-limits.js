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
export const limits = Object.freeze({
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
export const profile = (plan) => (plan?.planner === undefined ? standard : limits)
export const previous = Object.freeze({
  bytes: 32 * 1024,
  rules: 32,
  assignments: 32,
  registers: 16,
  depth: 14,
  budget: 65536,
})
export const sizeError = '策略文件超限，普通策略 128 KiB，含 planner 的策略 512 KiB'
export const planBytes = (p) => new TextEncoder().encode(JSON.stringify(p)).length
// Preserve the original detached column numbers in every short plan.
export const columnStride = (p) =>
  p.rules.length <= previous.rules
    ? previous.rules
    : p.rules.length <= standard.rules
      ? standard.rules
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
