// Only transition.mjs resolves the company import here. Imported explicitly
// by that script before it dynamically imports the renderer.
import {combatLayers as base} from '../../combat-clips.js'
let subject=null
export function mask(id){subject=id}
export function combatLayers(state,s,t,gait){
  return base(state,subject===s.u.id?{...s,travelSpeed:0}:s,t,gait)
}
