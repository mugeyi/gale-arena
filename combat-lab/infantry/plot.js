import {Vector3} from 'three'
import {shape,possible} from './profiles.js'
import {sub,unit,cross,add,disk} from './geometry.js'
const colors={B:'#68f6d7',C:'#ff9268',pose:'#e4f4ff'}
function weapon(pose,k){
  return pose.path[k===6?0:2]
}
export function plot(overlay,camera,win,table,witness,options,hits,flags,t){
  const ctx=overlay.getContext('2d')
  const width=overlay.clientWidth,height=overlay.clientHeight
  const screen=p=>{
    const v=new Vector3(...p).project(camera)
    return Math.abs(v.z)>1?null:[(v.x+1)*width/2,(1-v.y)*height/2]
  }
  function line(points,color,size=2,dash=[]){
    const xy=points.map(screen)
    if(xy.some(p=>!p))return
    ctx.beginPath()
    ctx.moveTo(...xy[0])
    for(const q of xy.slice(1))ctx.lineTo(...q)
    ctx.strokeStyle=color
    ctx.lineWidth=size
    ctx.setLineDash(dash)
    ctx.stroke()
  }
  function dot(point,color,r,ring){
    const xy=screen(point)
    if(!xy)return
    ctx.beginPath()
    ctx.arc(...xy,r,0,2*Math.PI)
    ctx.setLineDash([])
    if(!ring){ctx.fillStyle=color;ctx.fill()}
    ctx.strokeStyle=ring?color:'#081114';ctx.lineWidth=ring?2.5:1.3;ctx.stroke()
  }
  function axes(p){
    if(!p.edge||win.clip>=6)return
    const [base,m,tip]=p.path
    const across=unit(sub(p.edge,m)),normal=unit(cross(across,sub(tip,base)))
    const point=add(m,across,.16)
    line([add(m,across,-.16),point],'#ffd181',2)
    dot(point,'#ffd181',3)
    line([m,add(m,normal,.17)],'#b5a1ff',2)
  }
  if(win.invalid)return
  const candidates=possible(win)
  ctx.save()
  for(const method of ['B','C','pose']){
    if(!flags[method]||(method==='pose'?!witness:win.commander))continue
    const color=colors[method],isPose=method==='pose'
    const frame=x=>isPose?witness.trace[Math.round((x+3)*16)]:shape(win,{method,table,candidates,lock:options.lock},x)
    const end=win.frames[3][win.id].dead===win.w?0:1
    let points=[]
    for(let i=-48;i<=end*16;i++){
      if(isPose&&witness.seams.some(s=>s.flag&&s.t*16===i-1)){
        line(points,color+'60',1.35,[2,3])
        points=[]
      }
      const p=frame(i/16)
      points.push(weapon(p,win.clip))
    }
    line(points,color+'60',1.35,isPose?[2,3]:[])
    const h=hits[method]
    if(h?.point){
      ctx.globalAlpha=Math.abs(t-h.t)<.04?1:.66
      dot(h.point,color,method==='B'?10:method==='C'?7:5,true)
    }
    ctx.globalAlpha=1
    if(t>end)continue
    const p=isPose&&witness.seams.some(s=>s.flag&&t>s.t&&t<s.t+1/16)?
      frame(Math.ceil(t*16)/16):frame(t)
    if(win.clip===6){
      const rows=disk(p.path).rows
      line([...rows.map(r=>r.a),...rows.slice().reverse().map(r=>r.b),rows[0].a],color,2)
    }else{
      if(win.clip>6)line(p.path.slice(0,2),color+'c0',1.8,[5,4])
      line(win.clip>6?p.path.slice(1):p.path,color,isPose?2:3,method==='B'?[7,4]:[])
    }
    dot(weapon(p,win.clip),color,4)
    if(flags.edge&&(isPose||(!flags.pose&&method==='C')))axes(p)
  }
  ctx.restore()
}
