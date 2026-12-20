import {sub,dot,unit,cross,mix,len,quant,add} from './geometry.js'
import {possible,shape} from './profiles.js'
const q=x=>quant(x,1000)
export const techniques={trueEdge:'正刃候选',falseEdge:'反刃候选',flat:'剑身侧拍',thrust:'剑尖直刺',
  uncertain:'擦触／未定',slow:'低速接触',slide:'沿刃滑动'}

// Geometric labels, not damage. "Positive" uses the +X bevel of the
// assembled weapon. It does not infer finger placement or handedness.
export function classify(axis,edge,velocity,normal,fraction){
  const along=unit(axis)
  const side=unit(cross(edge,along))
  const across=unit(cross(along,side))
  const axial=dot(velocity,along),e=dot(velocity,across),flat=dot(velocity,side)
  const speed=len(velocity),lateral=Math.hypot(e,flat)
  const incoming=dot(normal,velocity)
  const edgeRatio=Math.abs(e)/(lateral||1), tipRatio=axial/(speed||1)
  // Inclination of the transverse sweep, in the horizontal/vertical frame.
  const swing=add(velocity,along,-axial)
  const angle=Math.atan2(Math.abs(swing[1]),Math.hypot(swing[0],swing[2]))*180/Math.PI
  const form=angle<22.5?'横斩':angle<67.5?(swing[1]<0?'斜下斩':'斜上斩'):(swing[1]<0?'下劈':'上挑')
  let type='uncertain'
  if(speed<.35)type='slow'
  else if(fraction>=.915&&tipRatio>=.82&&dot(normal,along)>.5&&incoming>.25)type='thrust'
  else if(lateral<.35||lateral/speed<.35)type='slide'
  else if(edgeRatio<=.5||Math.abs(dot(normal,side))>.80)type='flat'
  else if(edgeRatio>=.8&&Math.sign(e)*dot(normal,across)>.4&&incoming>.25)
    type=e>0?'trueEdge':'falseEdge'
  return {type,form:type==='thrust'?'直刺':form,speed:q(speed),axial:q(axial),edge:q(e),flat:q(flat),
    incoming:q(incoming),edgeRatio:q(edgeRatio),tipRatio:q(tipRatio),fraction:q(fraction),angle:q(angle)}
}

// Measure the velocity at the *same* material point on each participant,
// including shield motion. The short centred difference is a diagnostic,
// with a one-sided derivative at the ends of the captured range.
export function bladeContact(win,table,hit,options={}){
  if(!hit.point||win.clip>5||options.method==='B')return null
  const n=options.n??table.n, i=Math.round(hit.t*n)
  const dt=Math.max(1,Math.round(n/32))
  const t0=Math.max(-3*n,i-dt)/n,t1=Math.min(n,win.frames[3][win.id].dead===win.w?0:n,i+dt)/n
  const at=t=>shape(win,{method:'C',table,candidates:possible(win),...options},t)
  const pose=at(i/n)
  const relative=frame=>{
    const s=frame.parts[hit.spine],receiver=frame.receivers.find(x=>x.id===hit.who)
    const r=hit.bar<0?receiver.body:receiver.shield.rows[hit.bar]
    return sub(mix(s.a,s.b,hit.source),mix(r.a,r.b,hit.receiver))
  }
  const velocity=sub(relative(at(t1)),relative(at(t0))).map(v=>v*20/(t1-t0))
  const [a,b,c]=pose.path
  const p=pose.parts[hit.spine],fraction=1-len(sub(c,mix(p.a,p.b,hit.source)))/Math.hypot(.152,.933)
  const result=classify(sub(c,a),sub(pose.edge,b),velocity,hit.normal,fraction)
  // No new incision can be inferred from a pose already overlapping.
  result.clearEntry=!hit.initial&&!hit.graze&&hit.code==='body'
  result.candidate=result.clearEntry&&['trueEdge','falseEdge','thrust'].includes(result.type)
  return result
}
