// Assemble an isolated experiment from an existing R2-compatible snapshot.
// No link back to a changing working tree for simulation, rendering or poses.
import {readFileSync,mkdirSync,writeFileSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import {join,dirname} from 'node:path'
import assert from 'node:assert/strict'
const root=fileURLToPath(new URL('../../',import.meta.url)), work=join(root,'.work')
const sha=b=>createHash('sha256').update(b).digest('hex')
const source=process.argv[2]??'8ab7bfdaa03f12aa63ff6de102605d2aafeed6a60548222f519cb33e16d55ecb'
assert(/^[a-f0-9]{64}$/.test(source))
const dir=join(work,'combat-lab-'+source)
const base=JSON.parse(readFileSync(join(dir,'manifest.json')))
assert.equal(base.build,source)
assert.equal(sha(JSON.stringify(base.files)),source)
assert.equal(sha(JSON.stringify(base.engineFiles)),base.engine)
const output=join(work,'combat-infantry-'+Date.now())
mkdirSync(output)
const files={}
function put(f,data,expected) {
  assert(/^(?:[\w-]+\/)*[\w.-]+\.(?:js|mjs|md|html|css|json|glb)$/.test(f),f)
  const p=join(output,f)
  const digest=sha(data)
  if(expected)assert.equal(digest,expected,f)
  mkdirSync(dirname(p),{recursive:true})
  writeFileSync(p,data,{flag:'wx'})
  assert(readFileSync(p).equals(data))
  files[f]=digest
}
for(const [f,h] of Object.entries(base.files))put(f,readFileSync(join(dir,f)),h)
for(const f of ['combat-lab/hook.mjs','combat-lab/serve.mjs','combat-lab/files.mjs',
  'source-inputs.js','node_modules/three/package.json'])put(f,readFileSync(join(root,f)))
assert.equal(JSON.parse(readFileSync(join(output,'node_modules/three/package.json'))).version,base.three)
put('package.json',Buffer.from(JSON.stringify({type:'module',private:true})))
for(const name of readdirSync(new URL('.',import.meta.url)).sort()){
  if(!/^[\w-]+\.(?:m?js|html|css)$/.test(name)&&name!=='protocol.md')continue
  put('combat-lab/infantry/'+name,readFileSync(new URL(name,import.meta.url)))
}
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trimEnd()
const meta={base,files,build:sha(JSON.stringify(files)),node:process.version,
  workspaceAtPack:{head:git('rev-parse','HEAD'),status:git('status','--short','--branch')}}
writeFileSync(join(output,'lab.json'),JSON.stringify(meta,null,2),{flag:'wx'})
console.log(output)
