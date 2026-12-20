import {edgeTest as original} from '../trial/sweep.js'

// interval() has already decided who, zone, bar, time and priority.
// Do not change valid K evaluations, including its coarse body samples.
// Only complete a missing shield reference for the selected rider.
function selected(f,h){
  const first=f.receivers.find(r=>r.id===h.who)
  if(first?.shield||h.zone!=='rider')return f
  const rider=f.receivers.find(r=>r.id===h.who&&r.zone===h.zone)
  if(!rider?.shield?.rows[h.bar])throw Error('Absent rider shield at selected bar')
  return {...f,receivers:[rider]}
}
export function edgeTest(a,b,h){
  if(h.bar<0||h.zone!=='rider')return original(a,b,h)
  return original(selected(a,h),selected(b,h),h)
}
