// Dedicated static audit preloader. The entry point itself goes through resolve().
import {registerHooks} from 'node:module'
const names=['facts.js','competition.js','events.js','groups.js','single.js','index.js',
  'format.js','cli.mjs','verify.mjs','guard.mjs']
const permitted=new Set(names.map(name=>new URL(name,import.meta.url).href))
const builtins=new Set(['node:fs','node:path','node:assert/strict','node:crypto','node:module'])
const loaded=new Set()
registerHooks({
  resolve(specifier,ctx,next) {
    const item=next(specifier,ctx)
    if(!permitted.has(item.url)&&!builtins.has(item.url)) throw new Error('Blocked outside static module boundary')
    loaded.add(item.url.startsWith('node:')?item.url:item.url.split('/').at(-1))
    return item
  }
})
export const audit=()=>({names,builtins:[...builtins],loaded:[...loaded].sort(),policy:'reject all other module URLs'})
process.on('exit',()=>{
  process.stderr.write('static-only allowlist: '+[...loaded].sort().join(', ')+'\n')
})
