// Process-local counterpart of the browser import map for the dedicated probes.
import { registerHooks } from 'node:module'
const company = new URL('../company.js', import.meta.url).href
const wrist = new URL('./wrist.js', import.meta.url).href
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL === company && specifier === 'three') return {url:wrist, shortCircuit:true}
    return next(specifier, context)
  }
})
