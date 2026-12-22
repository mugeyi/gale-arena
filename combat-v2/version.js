// Fixed wire identifiers. There is no runtime selector for combat rules.
export const combatVersion = 2
export const reportVersion = 11
export const movementVersion = 1
export const extendedReportVersion = 12
export const previousCup = Object.freeze({
  format: 'gale-cup/5',
  api: 'gale-plan/5',
  rules: 'gale-m4/4',
})
export const capacityCup = Object.freeze({
  format: 'gale-cup/6',
  api: 'gale-plan/6',
  rules: 'gale-m4/4',
})
export const tacticalReportVersion = 13
export const tacticalCup = Object.freeze({
  format: 'gale-cup/7',
  api: 'gale-plan/7',
  rules: 'gale-m4/4',
})
export const plannerReportVersion = 14
export const plannerCup = Object.freeze({
  format: 'gale-cup/8',
  api: 'gale-plan/8',
  rules: 'gale-m4/4',
})
export const coordinationReportVersion = 15
export const coordinationCup = Object.freeze({
  format: 'gale-cup/9',
  api: 'gale-plan/9',
  rules: 'gale-m4/4',
})
export const expandedReportVersion = 16
export const expandedCup = Object.freeze({
  format: 'gale-cup/10',
  api: 'gale-plan/10',
  rules: 'gale-m4/4',
})
export const feedbackReportVersion = 17
export const currentCup = Object.freeze({
  format: 'gale-cup/11',
  api: 'gale-plan/11',
  rules: 'gale-m4/4',
})
// Read-only names used by the original acceptance harness.
export { combatVersion as newCombatVersion }
export const combatRules = currentCup.rules
