import {Vector3} from 'three'
import {weapon} from './space.js'
import {hedge} from './close.js'
import {arrowAt,silhouette} from './space.js'
const f=x=>Number(x.toFixed(3))
const degrees=x=>Math.round(x*180/Math.PI)+'°'
const modes={shoot:'射箭',charge:'夹枪冲锋',point:'主动刺',pike:'对骑出枪',great:'大剑',sabre:'骑剑',hedge:'拒马'}
const parts={body:'身体',rider:'骑手',mount:'马身',neck:'马颈',shield:'盾面',down:'倒地者'}
const words={prepare:'起手',aim:'定瞄',align:'定向',release:'离弦',friend:'友军挡箭',intercept:'前敌截箭',wide:'落空',
  rear:'超过骑射角',angle:'超出角度',arrive:'命中',flinch:'受击撤射',range:'脱离射程',cancel:'撤令',interrupted:'受击中断',
  lost:'目标已亡',denied:'拒马先到',wall:'枪尖触马',drive:'冲势不足',land:'命中',screen:'前敌阻挡',ally:'友军阻挡',
  shaft:'仅触杆身',self:'自马挡剑',overlap:'枪尖已越过',side:'枪尖侧擦',miss:'未接触'}
const labels={arrow:'箭中',fire:'离弦',charge:'冲锋',brace:'成阵刺',strike:'命中',cut:'出剑',checked:'冲锋受制',
  'draw-sword':'拔剑','sword-ready':'剑就绪','draw-bow':'取弓','bow-ready':'弓就绪','draw-lance':'取枪',
  'lance-ready':'枪就绪','kit-cancel':'换装中断','mount-down':'战马倒地',unseated:'落马','on-foot':'起身',
  'mount-loose':'战马脱离',death:'阵亡'}
export function verb(e){
  const r=e.kind
  if(labels[r])return labels[r]
  return (labels[r.split('-')[0]]??r)+(r.endsWith('-mount')?' · 马伤':r.endsWith('-block')?' · 盾挡':'')
}
export const duplicate=(r,e)=>r.notes.some(n=>n.field&&n.id===e.id&&n.tick===e.tick&&(
  n.code==='release'&&e.kind==='fire'||['land','wall','arrive','intercept'].includes(n.code)&&(e.damage||e.horse)))
export function entry(n,r,actor){
  const h=n.hit,t=n.tick
  const event=r.log.find(e=>e.tick===t&&e.id===n.id&&e.target===h?.who&&(e.damage||e.horse))
  const part=h?' · '+(h.who===n.target?'':actor(h.who)+' ')+parts[h.part]:''
  const minus=event?'　'+(event.horse?'马':'')+'−'+(event.horse||event.damage):''
  const extra=n.code==='prepare'?' · 终点 '+n.end+' / 再动 '+n.ready:
    n.code==='release'?' · '+(n.arrow.end-n.tick)+' 步　'+degrees(n.yaw):
    n.code==='align'?' · 校向 '+degrees(n.adjust):n.code==='wall'?' · 稳定 '+n.held+' 步':
    n.code==='rear'?' · '+degrees(n.yaw)+' / '+degrees(n.limit):''
  return {...n,main:!['prepare','aim','release','align'].includes(n.code),when:h?.t??t,
    text:modes[n.mode]+' '+words[n.code]+part+extra+minus,impact:h?'　接触 '+f(h.t):''}
}
export function head(r){
  const important=r.notes.filter(n=>n.field&&!['prepare','align','aim','release'].includes(n.code))
  return important.find(n=>n.mode==='sabre'&&n.code==='land')??important.find(n=>n.code==='wall')??important[0]
}
export function display(p,b,t,id,target,proxy){
  const r=p.r,u=b.units[id],s=u.field
  const prev=t<b.tick?Math.max(0,Math.floor(t)):b.tick
  const horses=r.mountHP[prev]
  for(const i of [id,target]){
    const v=b.units[i]
    if(v.mount!=null&&horses)p.vitals.innerHTML+='　<span class="'+(v.team?'blue':'red')+'">马'+i+' '+horses[v.mount]+'</span>'
  }
  const own=r.notes.filter(n=>n.field&&n.id===id&&n.target===target)
  const event=own.find(n=>n.hit&&Math.abs(t-n.hit.t)<(n.code==='wall'?1.2:.55))
  const draw=own.findLast(n=>n.code==='release'&&t>=n.tick&&t<=n.arrow.end)
  const stop=draw&&own.find(n=>n.start===draw.start&&n.hit)
  const canvas=p.marks,c=canvas.getContext('2d')
  const xy=q=>{const v=new Vector3(...q).project(p.scene.camera);return [(1+v.x)*canvas.clientWidth/2,(1-v.y)*canvas.clientHeight/2]}
  function trace(a,z,color,w=2,dash=[]){
    c.beginPath();c.moveTo(...xy(a));c.lineTo(...xy(z));c.strokeStyle=color;c.lineWidth=w;c.setLineDash(dash);c.stroke()
  }
  function dot(q,r,color){
    c.beginPath();c.arc(...xy(q),r,0,2*Math.PI);c.fillStyle=color;c.fill()
  }
  const relevant=own.length||u.k>=2||b.units[target].mounted
  if(!relevant)return
  c.save()
  const step=t-b.tick+1
  let detail='沿用原判定　·　按事件和生命对照'
  if(draw){
    const a=draw.arrow,end=stop?.hit.t??a.end,now=Math.min(t,end)
    detail='飞行 '+f(now-a.start)+' / '+(a.end-a.start)+' 步　·　射手移速 '+draw.pace.toFixed(2)+' m/s　·　侧角 '+degrees(draw.yaw)
    if(proxy&&t<=end+.55){
      for(let i=0;i<36;i++){
        const l=a.start+(end-a.start)*i/36,z=a.start+(end-a.start)*(i+1)/36
        trace(arrowAt(a,l),arrowAt(a,z),z<=now?'#ffda70':'#f8d27f80',2,z<=now?[]:[4,4])
      }
      dot(arrowAt(a,now),4,'#fff3b3')
    }
  }else if(s&&s.target===target&&t>=s.start-1&&t<=s.end){
    detail=modes[s.mode]+'　·　第 '+s.end+' 步到期'
    if(s.mode==='shoot'){
      detail+=(s.lock?'　·　已定瞄':'　·　跟随目标')+'　·　'+(u.mounted?'骑射':'步射')
    }else if(t>=s.open&&s.axis!=null){
      const w=weapon(s,u,t,step)
      detail+='　·　'+(s.mode==='charge'?'助跑 '+f(u.approach)+' m　·　压枪 '+u.level+'/11':'校向 '+degrees(s.adjust??0))
      if(proxy){
        trace(w.hand,w.blade.a,'#b6c4cb',3)
        trace(w.blade.a,w.blade.b,'#ffd456',4)
        dot(w.blade.b,4,'#fff3bc')
      }
    }
  }else if(!own.length&&u.stroke){c.restore();return}
  if(event?.code==='wall'){
    const q=hedge(u,b.units[target],step,event.hit.rear,b.trial.field)
    detail='已稳阵 '+event.held+' 步　·　'+(event.hit.rear?'后排':'前排')+'　·　再动 '+event.ready
    if(proxy){trace(q.hand,q.point.a,'#cae9ef',3);trace(q.point.a,q.point.b,'#ffd456',5)}
  }
  if(proxy&&b.tick&&event){
    const v=b.units[event.hit.who]
    if(v.px!=null){
      const bars=silhouette(v,step,event.mode==='shoot'&&b.trial.field.wide).parts
      for(const l of bars)if(l.part==='shield')trace(l.a,l.b,'#68ffe2b0')
      else if(l.part===event.hit.part)trace(l.a,l.b,'#9fdbefaa',4,[4,3])
    }
    if(t>=event.hit.t-.00001){
      const q=event.hit.point
      dot(q,11,'#ff644e60');dot(q,6,'#fff3db');dot(q,4,'#e64e32')
    }
  }
  const n=event??own.find(n=>n.code==='rear'&&Math.abs(t-n.tick)<.75)
  if(n?.code==='rear')detail='朝向差 '+degrees(n.yaw)+'　·　允许 '+degrees(n.limit)+'　·　未释放'
  if(n?.closing!=null)detail+='　·　接近 '+n.closing.toFixed(2)+' m/s'
  p.detail.textContent=detail
  c.restore()
}
