import {add,sub,mix,len,unit,quant} from '../infantry/geometry.js'
import {frame,spacing} from './shape.js'
import {probe,cast,path} from './probes.js'
import {techniques} from '../infantry/edge.js'
const el=id=>document.getElementById(id)
const mm=(a,b)=>Math.round(len(sub(a,b))*1000)
const coord=p=>p.toArray()
function sockets(f,one){
  const rear=coord(one.hand)
  const axis=unit(sub(f.path[2],f.hand))
  return {rear,left:add(rear,axis,spacing)}
}

export function inspect(p,b,id,target,t){
  const u=b.units[id],s=u.stroke
  let text='当前没有进行中的近战动作'
  if(!b.trial)text='现行判定按距离和角度结算'
  else if(s&&!s.cancelled&&t>=s.start&&t<=s.end&&s.target===target){
    const info=p.r.notes.find(n=>n.id===id&&n.start===s.start&&n.code==='start')
    const h=p.r.notes.find(n=>n.id===id&&n.start===s.start&&n.hit?.t<=t)?.hit
    const details=['动作 '+String(s.clip).padStart(2,'0')]
    if(s.grip!=null)details.push('移握 '+s.grip.toFixed(2)+' m')
    if(info?.index>0)details.push('择路 '+(info.index+1)+' / '+info.examined.length)
    if(t>=s.end-3&&b.trial.sweep){
      const f=frame(u,[b.units[target]],b.tick,t-b.tick+1,b.trial.guard,b.trial.lift)
      if(s.clip>=7&&p.one.weapon?.kind==='长枪'){
        const diff=mm(f.path[2],coord(p.one.weapon.tip))
        if(f.hand&&p.one.left)details.push('前手待移 '+mm(sockets(f,p.one).left,coord(p.one.left))+' mm')
        details.push('尖差 '+diff+' mm')
      }else if(h?.edge){
        details.push('刃向比 '+h.edge.edgeRatio.toFixed(2))
        if(h.edge.cap!=null)details.push('权重上限 '+h.edge.cap.toFixed(2))
      }
      if(s.clip<7&&f.receivers[0].shield&&p.two.shield){
        const actual=p.two.left.clone().set(.06,0,0).applyMatrix4(p.two.shield.mat)
        details.push('盾心差 '+mm(f.receivers[0].shield.centre,coord(actual))+' mm')
      }
    }
    text=details.join('　·　')
  }else if(s&&t>s.end)text='此动作已结束　·　下一次起手不早于第 '+u.ready+' 步'
  p.detail.textContent=text
}
export function annotate({p,f,spot,line,proposal}){
  if(!proposal)return
  if(f.hand&&p.one?.hand&&p.one?.left){
    const {rear,left}=sockets(f,p.one)
    line(f.path[0],f.hand,'#d693f4',3,[7,3])
    line(rear,left,'#59f9c7',4)
    line(coord(p.one.left),left,'#ed98fd',2,[3,2])
    for(const point of [rear,left]){
      spot(point,6,'#123d34');spot(point,4,'#7bfed3')
    }
    spot(f.path[0],4,'#e3adff')
  }
  if(f.edge){
    line(f.path[1],add(f.path[1],unit(f.edge),.16),'#67ffcf',3)
    line(f.path[1],add(f.path[1],unit(f.edge),-.16),'#e7a4fa',3)
  }
}
const choices=[['正刃',22,.7,0],['反刃',3,.7,2],['侧拍',1,.7,3],['尖刺',8,.9,0]]
function drawCase(index){
  const k=3,[,i,f,d]=choices[index],centre=probe(k,i,f,d*Math.PI/2)
  const h=cast(k,centre,.06),q=path(k,h.t)
  const canvas=el('edgeCanvas'),ctx=canvas.getContext('2d')
  const project=a=>[610+960*(a[0]-centre[0])+290*(a[2]-centre[2]),260-960*(a[1]-centre[1])+170*(a[2]-centre[2])]
  const line=(a,b,color,w)=>{
    ctx.strokeStyle=color;ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(...project(a));ctx.lineTo(...project(b));ctx.stroke()
  }
  const dot=(a,r,color)=>{ctx.fillStyle=color;ctx.beginPath();ctx.arc(...project(a),r,0,Math.PI*2);ctx.fill()}
  ctx.fillStyle='#101a19';ctx.fillRect(0,0,1280,540)
  ctx.lineCap='round'
  ctx.fillStyle='#22322f'
  for(let i=0;i<1280;i+=50)ctx.fillRect(i,0,1,540)
  for(let j=0;j<540;j+=50)ctx.fillRect(0,j,1280,1)
  for(let i=6;i>=1;i--){
    const pose=path(k,Math.max(-3,h.t-i*.075))
    line(pose.a,pose.c,'#89abb22f',9)
  }
  dot(centre,58,'#89d4f96b')
  dot(centre,5,'#b4e3ff')
  line(q.a,q.c,'#ffce75',12)
  const local=t=>{const a=path(k,t);return mix(a.a,a.c,h.source)}
  const start=local(h.t)
  for(const k of [-1,1]){
    const end=add(start,unit(q.edge),.16*k)
    line(start,end,k<0?'#e7a4fa':'#67ffcf',5)
    dot(end,9,k<0?'#e7a4fa':'#67ffcf')
  }
  dot(h.point,12,'#ef785a')
  const move=unit(sub(local(h.t+.04),local(h.t-.04)))
  const a=add(start,move,-.24),b=add(start,move,-.045)
  line(a,b,'#fff',4)
  const [x,y]=project(b),[x0,y0]=project(a)
  const dir=Math.atan2(y-y0,x-x0)
  ctx.fillStyle='#fff';ctx.beginPath();ctx.moveTo(x,y)
  for(const angle of [dir+.55,dir-.55])ctx.lineTo(x-19*Math.cos(angle),y-19*Math.sin(angle))
  ctx.fill()
  ctx.font='26px Microsoft YaHei';ctx.fillStyle='#c3d2c9'
  ctx.fillText('Act_03    /    W '+quant(h.t,1000)+' 步',36,48)
  ctx.fillText('首次接触',684,270)
  el('details').textContent=techniques[h.edge.type]+'　·　刃长位置 '+(h.source*100).toFixed(1)+'%　·　刃向比 '+
    h.edge.edgeRatio.toFixed(2)+'　·　伤害权重上限 '+h.edge.cap.toFixed(2)
  for(const [j,b] of [...el('types').children].entries())b.classList.toggle('active',j===index)
}
export function setupReview(){
  for(const [index,[label]] of choices.entries()){
    const button=document.createElement('button')
    button.textContent=label
    button.onclick=()=>drawCase(index)
    el('types').append(button)
  }
  el('edgeLab').onclick=()=>{el('edgeDialog').showModal();drawCase(0)}
}
