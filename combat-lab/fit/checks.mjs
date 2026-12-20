export function adaptChecks(s,edit){
  const replace=(a,b)=>{s=edit(s,a,b)}
  replace("import {captureTests} from './examples.mjs'","import {verify,control} from '../fit/verify.mjs'\nimport {titles} from '../fit/options.js'")
  replace("if(code==='lock'){","if(code==='measure'){assert.equal(tick,end-7);continue}\n    if(code==='lock'){")
  replace("['A','V'].includes(key)","['A','V','F'].includes(key)")
  replace("  validate(r,label)","  validate(r,label)\n  control(r,caseKey,key)")
  replace("const times={A:[],V:[]}","const times={A:[],V:[],F:[]}")
  replace("j%2?['V','A']:['A','V']","j%2?['F','V','A']:['A','V','F']")
  replace('for(const k of Object.keys(variants)){',"for(const k of ['A','V',...Object.keys(titles)]){")
  replace("pairs[k]=difference(r,runs.V)","pairs[k]=difference(r,runs.F)")
  replace('const examples=captureTests(cases)','const examples=verify(cases)')
  return s
}
