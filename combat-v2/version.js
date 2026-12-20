// Fixed wire identifiers. There is no runtime selector for combat rules.
export const combatVersion = 2
export const reportVersion = 11
export const movementVersion = 1
export const currentCup = Object.freeze({
  format: 'gale-cup/5',
  api: 'gale-plan/5',
  rules: 'gale-m4/4',
})
// Read-only names used by the original acceptance harness.
export { combatVersion as newCombatVersion }
export const combatRules = currentCup.rules
