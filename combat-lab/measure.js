import * as T from 'three'
// Unilateral evidence only: a positive separating projection bounds the
// distance below. Overlapping projections cannot establish actual contact.
const axes=[]
for(const x of [0,1])for(const y of [-1,0,1])for(const z of [-1,0,1])
  if(x || y>0 || (!y && z>0))axes.push(new T.Vector3(x,y,z).normalize())
function project(parts){
  const min=axes.map(()=>Infinity),max=axes.map(()=>-Infinity)
  const p=new T.Vector3()
  for(const {mesh,mat} of parts){
    for(let j=0;j<mesh.geometry.attributes.position.count;j++){
      mesh.getVertexPosition(j,p).applyMatrix4(mat)
      for(let k=0;k<axes.length;k++){
        const v=p.dot(axes[k])
        if(v<min[k])min[k]=v
        if(v>max[k])max[k]=v
      }
    }
  }
  return {min,max}
}
export function separation(one,two) {
  if(!one.weapon?.mesh || !two.root || one.weapon.kind==='飞箭')return null
  const parts=[]
  two.root.traverseVisible(o=>{if(o.isSkinnedMesh)parts.push({mesh:o,mat:o.matrixWorld})})
  if(!parts.length)return null
  if(two.shield)parts.push(two.shield)
  const a=project([one.weapon]),b=project(parts)
  return Math.max(...axes.flatMap((_,i)=>[a.min[i]-b.max[i],b.min[i]-a.max[i]]))
}
