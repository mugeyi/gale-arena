import * as T from 'three'
import { soldiers } from '../art.js'
import { changing } from '../cavalry.js'
import { poseOf } from './wrist.js'
import { display } from './timeline.js'
const V=T.Vector3, M=T.Matrix4
export const pt=(m,x=0,y=0,z=0)=>new V(x,y,z).applyMatrix4(m)

function held(group,names,hand,shift=0) {
  const mat=new M(), tip=new V()
  let best=null, d=.001
  for(const name of names) {
    const mesh=group.getObjectByName(name)
    if(!mesh)continue
    for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,mat)
      const gap=tip.set(0,shift,0).applyMatrix4(mat).distanceTo(hand)
      if(gap<d){d=gap;best={mesh,mat:mat.clone(),gap}}
    }
  }
  return best
}

// With all people drawn, the last looseArrow instances follow b.arrows order.
// Earlier instances are still nocked. Use the actual mesh, including art.js's
// release blend from the right hand during the first flight interval.
export function flying(group,b,t,id) {
  const current=b.arrows.filter(a=>t>=a.start&&t<a.end)
  const i=current.findIndex(a=>a.id===id)
  const mesh=group.getObjectByName('looseArrow')
  if(i<0 || !mesh || mesh.count<current.length)return null
  const mat=new M()
  mesh.getMatrixAt(mesh.count-current.length+i,mat)
  return {mat,mesh,kind:'飞箭',tip:pt(mat),grip:pt(mat,-.689),mid:pt(mat,-.35),start:current[i].start}
}

export function observe(group,b,t,id){
  const u=b.units[id]
  const root=group.getObjectByName('Soldier-'+id)
  const arrow=flying(group,b,t,id)
  if(!root?.visible) return {weapon:arrow,layers:[]}
  const bone=name=>new V().setFromMatrixPosition(root.getObjectByName(name).matrixWorld)
  const hand=bone('WeaponR'), left=bone('WeaponL')
  const pose=poseOf(root)
  const layers=(pose?.layers??[]).filter(l=>l.name.endsWith('/upper')).sort((a,b)=>b.weight-a.weight)
  const body={hip:bone('Pelvis'),chest:bone('Thorax'),head:bone('Head')}
  let shield
  if(u.k===0 || u.buckler){
    const name=u.k===4?'round4':'gear'+u.k+'-1'
    const prop=held(group,[name+'fine',name],left)
    if(prop) shield={...prop,radius:u.k===0?.435:.29}
  }
  let weapon=arrow
  if(!arrow && !changing(u) && u.hp && (!u.fall||u.up)){
    let spec
    if(layers[0]?.name==='Act_06/upper' && shield){
      weapon={...shield,kind:'盾击',grip:left,mid:pt(shield.mat,.08),tip:pt(shield.mat,.2)}
    } else if (u.kit===1){
      spec=u.k===2?[['greatfine','great'],'大剑',1.04]:[['sabre3'],'骑剑',.826]
    } else if (u.k===0) spec=[['gear01'],'直剑',.933,.152]
    else if (u.k===1) spec=[['gear11'],'长枪',2.361]
    else if (u.k===3) spec=[['gear31'],'骑枪',2.811]
    else if (u.k===2 || u.k===4) weapon={kind:'弓手',tip:hand,grip:left,mid:left.clone().lerp(hand,.5)}
    if(spec){
      const [names,kind,len,x=0]=spec
      const shift=u.k===1 ? (root.userData.pike?.rear??0) : 0
      const prop=held(group,names,hand,shift)
      if(prop){
        const {mat}=prop
        const pike=u.k===1 || (u.k===3&&!u.kit)
        weapon={...prop,kind,grip:pt(mat,0,shift),tip:pt(mat,x,len),
          mid:pt(mat,x/2,pike?len-.361:len/2),
          base:pt(mat,0,pike?-1.035:.1)}
      }
    }
  }
  return {root,body,weapon,shield,hand,left,layers,corrected:!!pose?.corrected}
}

export function actors(horses,company){
  const group=new T.Group()
  const pose=soldiers(group,horses,company)
  function draw(run,b,t,calibrated,camera){
    const frame=display(run,b,t,calibrated)
    group.userData.calibrated=calibrated
    // An unset sun keeps all actors in the pose pass, even off camera.
    pose(frame,t,0,camera,true)
    group.updateMatrixWorld(true)
    return frame
  }
  return {group,draw,dispose(){
    group.removeFromParent()
    const owned=new Set()
    group.traverse(o=>{
      if(o.isInstancedMesh) o.dispose()
      if(o.isSkinnedMesh) o.skeleton.dispose()
      if(o.geometry&&!o.isSkinnedMesh)owned.add(o.geometry)
      if(o.material&&!o.isSkinnedMesh)owned.add(o.material)
      if(o.customDepthMaterial)owned.add(o.customDepthMaterial)
    })
    for(const x of owned)x.dispose()
    group.clear()
  }}
}
