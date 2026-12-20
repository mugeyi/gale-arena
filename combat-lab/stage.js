import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {ground,wrap} from '../sim.js'
import {actors,observe,pt} from './actors.js'
import {cursor,reach,direction,shieldAngle} from './timeline.js'
const V=T.Vector3
const up=new V(0,1,0)
const flat=(x,z,h=0)=>new V(x,ground(x,z)+h,z)
const arc=(u,o,r,a)=>flat(o.x+r*u.sign*Math.cos(a),o.z+r*u.sign*Math.sin(a),.025)
const tau=Math.PI*2

// Same heights and units as Gale Pass. The neutral sighting grid is a lab skin.
function surface() {
  const g=new T.PlaneGeometry(144,96,360,240).rotateX(-Math.PI/2)
  const p=g.attributes.position
  for(let i=0;i<p.count;i++)p.setY(i,ground(p.getX(i),p.getZ(i))-.008)
  g.computeVertexNormals()
  const m=new T.MeshStandardMaterial({color:0x354342,roughness:.95})
  m.onBeforeCompile=s=>{
    s.vertexShader='varying vec2 field;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nfield=position.xz;')
    s.fragmentShader='varying vec2 field;\n'+s.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 d=max(fwidth(field),vec2(.0001));
      vec2 cell=abs(fract(field-.5)-.5)/d;
      vec2 major=abs(fract(field*.2-.5)-.5)*5./d;
      float a=1.-smoothstep(.2,1.,min(cell.x,cell.y));
      float b=1.-smoothstep(.2,1.4,min(major.x,major.y));
      float crossmark=1.-smoothstep(.045,.06,max(cell.x*d.x,cell.y*d.y));
      float noise=fract(sin(dot(floor(field*144.),vec2(99.937,3.193)))*372.85);
      diffuseColor.rgb*=.92+noise*.16/(1.+50.*length(d));
      diffuseColor.rgb+=vec3(.034,.044,.043)*(a+.7*b+2.6*a*crossmark);
      float ring=abs(length(field)-5.);
      diffuseColor.rgb+=vec3(.09,.073,.045)*(1.-smoothstep(.006,.012+length(d),ring));
    `)
  }
  const floor=new T.Mesh(g,m)
  floor.receiveShadow=true
  return floor
}

export function field(canvas,overlay,invalidate) {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.21
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(38,1,.06,200)
  scene.background=new T.Color(0x172124)
  scene.fog=new T.FogExp2(0x172124,.033)
  const controls=new OrbitControls(camera,canvas)
  controls.screenSpacePanning=true
  controls.minDistance=1.25
  controls.maxDistance=76
  controls.maxPolarAngle=1.51
  const key=new T.DirectionalLight(0xffe1bf,3.65)
  key.castShadow=true
  key.shadow.mapSize.set(2048,2048)
  key.shadow.normalBias=.014
  key.shadow.bias=-.00015
  Object.assign(key.shadow.camera,{left:-10,right:10,bottom:-10,top:10,near:.15,far:50})
  key.shadow.camera.updateProjectionMatrix()
  const rim=new T.DirectionalLight(0xffefcd,2.85)
  rim.position.set(1,2,-4)
  const fill=new T.DirectionalLight(0xb2d8ff,1.4)
  fill.position.set(2,2,3)
  scene.add(key,key.target,rim,fill,new T.HemisphereLight(0xe3f2ff,0xd6c8af,1.85),surface())
  const ctx=overlay.getContext('2d')
  let w,h,run,cast,probe,scan,reader,tracks,mode='side',pivot,offset
  function resize(){
    w=Math.max(1,canvas.clientWidth);h=Math.max(1,canvas.clientHeight)
    const scale=Math.min(devicePixelRatio,1.6)
    camera.aspect=w/h
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(scale)
    renderer.setSize(w,h,false)
    overlay.width=w*scale;overlay.height=h*scale
    ctx.setTransform(scale,0,0,scale,0,0)
    if (controls.enabled && mode!=='free')pivot=null
    invalidate()
  }
  resize()
  new ResizeObserver(resize).observe(canvas)
  function load(newRun){
    cast?.dispose()
    probe?.dispose()
    cast=actors()
    probe=actors()
    scene.add(cast.group)
    run=newRun
    scan=cursor(run)
    reader=cursor(run)
    tracks=new Map()
  }
  function lens(which){
    mode=which
    pivot=null
    offset=null
    invalidate()
  }
  controls.addEventListener('change',()=>invalidate())
  controls.addEventListener('start',()=>{mode='free';invalidate()})
  function aim(a,b,u,v) {
    if(mode==='free')return
    if(!pivot || mode==='actor'){
      const high=u.mounted||v.mounted
      const middle=a.clone().lerp(b,.5)
      pivot=mode==='actor'?a.clone():middle
      pivot.y+=mode==='line'?1:high?1.38:1.08
      const distance=Math.max(high?5.7:4.1,(a.distanceTo(b)+2.7)/(.60*camera.aspect))
      const size=Math.max(.92,1.18/camera.aspect)
      if(mode==='high') offset=new V(0,distance*.90,distance*.21)
      if(mode==='side') offset=new V(-.09,high?.233:.20,1).multiplyScalar(distance)
      if(mode==='line') offset=new V(-.28,.69,1).multiplyScalar(Math.max(8*size,distance))
      if(mode==='actor')offset=new V(-.85,.78,high?5:3.85).multiplyScalar(size)
      controls.target.copy(pivot)
      camera.position.copy(pivot).add(offset)
      controls.update()
    }
  }
  function project(v){
    const p=v.clone().project(camera)
    if(p.z>1||p.z< -1)return null
    return [(p.x+1)*w/2,(1-p.y)*h/2]
  }
  function line(points,color,width=1.5,dash=[],fill=null){
    ctx.beginPath()
    for(let i=0;i<points.length;i++){
      const p=project(points[i])
      if(!p)return
      if(i===0)ctx.moveTo(...p)
      else ctx.lineTo(...p)
    }
    if(fill){ctx.fillStyle=fill;ctx.fill()}
    ctx.strokeStyle=color
    ctx.lineWidth=width
    ctx.setLineDash(dash)
    ctx.stroke()
  }
  function dot(v,color,r=3){
    const p=project(v)
    if(!p)return
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(...p,r,0,tau);ctx.fill()
  }
  const curve=(f,n=52)=>Array.from({length:n+1},(_,i)=>f(i/n))
  function sector(o,u,r,center,half,color){
    const edges=curve(t=>arc(u,o,r,center+(t*2-1)*half))
    line([o,...edges,o],color+'a0',1,[5,4],color+'13')
    line(edges,color,1.5)
  }
  function rings(o,u,color) {
    line(curve(t=>arc(u,o,u.r,u.a+t*tau)),color,1.7)
    line([arc(u,o,u.r,u.a-.16),arc(u,o,u.r+.17,u.a),arc(u,o,u.r,u.a+.16)],color,2,[],color)
  }
  function outline(obs,u){
    if(!obs.shield) return
    const {mat,radius}=obs.shield
    const x=u.k===0?.06:.04
    const p=pt(mat,x)
    line(curve(f=>pt(mat,x,Math.sin(f*tau)*radius,Math.cos(f*tau)*radius)),'#67ecdc',2,[],'#67ecdc22')
    line([p,pt(mat,x+.37)],'#67ecdc',2)
    dot(p,'#67ecdc')
  }
  function capsule(a,b,r,color) {
    const axis=b.clone().sub(a).normalize()
    if(axis.lengthSq()<.5)return
    const x=axis.clone().cross(Math.abs(axis.y)<.9?up:new V(1,0,0)).normalize()
    const z=axis.clone().cross(x).normalize()
    const lat=(f,c)=>c.clone().addScaledVector(x,r*Math.cos(f*tau)).addScaledVector(z,r*Math.sin(f*tau))
    for(const c of [a,b])line(curve(t=>lat(t,c),24),color,1.2)
    for(let i=0;i<4;i++){
      const p=lat(i/4,a),q=lat(i/4,b)
      const dir=p.clone().sub(a)
      const cap=(t,c,sign)=>c.clone().addScaledVector(dir,Math.cos(t*Math.PI/2)).addScaledVector(axis,sign*r*Math.sin(t*Math.PI/2))
      line([...curve(t=>cap(1-t,a,-1),7),p,q,...curve(t=>cap(t,b,1),7)],color,1.2)
    }
  }
  function trace(t,id,calibrated,weapon){
    if(!weapon)return
    const key=id+'-'+calibrated
    if(!tracks.has(key))tracks.set(key,new Map())
    const cache=tracks.get(key)
    const points=[]
    const step=6
    for(let i=Math.max(0,Math.floor((t-7)*step));i<t*step;i++){
      if(!cache.has(i)){
        const at=i/step, b=scan(at), f=probe.draw(run,b,at,calibrated,camera)
        const v=observe(probe.group,f,at,id).weapon
        cache.set(i,v?{kind:v.kind,tip:v.tip,mid:v.mid,start:v.start}:null)
      }
      const v=cache.get(i)
      if(v && v.kind===weapon.kind && v.start===weapon.start) points.push(v)
      else points.length=0
    }
    points.push(weapon)
    for(let j=1;j<points.length;j++){
      const a=points[j-1],b=points[j]
      ctx.globalAlpha=(j/points.length)**.65
      line([a.mid,a.tip,b.tip,b.mid],'#f9c26922',.7,[],'#ffbf5929')
      line([a.tip,b.tip],'#ffc770',2)
    }
    ctx.globalAlpha=1
    if(weapon.kind!=='弓手') line([weapon.base??weapon.grip,weapon.mid,weapon.tip],'#ffdfa0',2.1)
    dot(weapon.tip,'#ffca6e',6);dot(weapon.tip,'#fff7de',2.6)
  }
  function draw(t,id,target,calibrated,flags){
    const b=reader(t),u=b.units[id],v=b.units[target]
    const root=a=>flat(T.MathUtils.lerp(a.px??a.x,a.x,t-b.tick+1),T.MathUtils.lerp(a.pz??a.z,a.z,t-b.tick+1))
    const a=root(u),d=root(v)
    aim(a,d,u,v)
    key.target.position.copy(controls.target)
    key.position.copy(controls.target).add(new V(-7,14,7))
    const f=cast.draw(run,b,t,calibrated,camera)
    const one=observe(cast.group,f,t,id),two=observe(cast.group,f,t,target)
    renderer.render(scene,camera)
    ctx.clearRect(0,0,w,h)
    ctx.lineCap='round'
    const red='#ff8570', blue='#80c7ff'
    if(flags.feet){
      rings(a,u,u.team?blue:red);rings(d,v,v.team?blue:red)
    }
    if(flags.range && u.hp){
      sector(a,u,reach(u)+.17,direction(u),.77,'#f7bc61')
      line(curve(p=>arc(u,a,reach(u),direction(u)+(p*2-1)*.42)),'#f6e7b7',1.5,[3,3])
    }
    if(flags.shield){
      for(const [o,x,obs] of [[a,u,one],[d,v,two]]){
        if(shieldAngle(x)==null||!x.hp)continue
        sector(o,x,1.24,x.a,Math.acos(shieldAngle(x)),'#5be0d5')
        outline(obs,x)
      }
    }
    if(flags.body) for(const x of b.units){
      if(x.k===5||!x.hp)continue
      const obs=observe(cast.group,f,t,x.id)
      const color=x.team?'#8bceffbf':'#ff9b88bf'
      if(obs.body)capsule(obs.body.hip,obs.body.head,.235,color)
      if(x.mounted){
        const o=root(x).addScaledVector(up,1.12)
        const along=new V(Math.cos(x.a),0,Math.sin(x.a)).multiplyScalar(.67)
        capsule(o.clone().sub(along),o.add(along),.42,color)
      }
    }
    if(flags.trail) trace(t,id,calibrated,one.weapon)
    if(flags.events){
      const hit=run.log.find(e=>e.tick===Math.floor(t) && e.id===id && e.target===target && e.damage)
      if(hit){
        const arrow=hit.kind.startsWith('arrow')&&run.tails.get(hit.tick)?.find(a=>a.id===id)
        const center=arrow ? flat(arrow.x,arrow.z,1) : d.clone().addScaledVector(up,hit.horse?1.1:v.mounted?2:1.1)
        dot(center,'#fff2b555',12);dot(center,'#fff3c1',4)
      }
    }
    return {b,frame:f,one,two,mode}
  }
  function compareTips(t,id) {
    if(t+1/384>run.last)return null
    const tip=(time,mode)=>{
      const f=probe.draw(run,scan(time),time,mode,camera)
      const w=observe(probe.group,f,time,id).weapon
      return w?.kind==='骑剑' ? w.tip : null
    }
    const deltas=[]
    for(const mode of [false,true]){
      const a=tip(t,mode),b=tip(t+1/384,mode)
      if(!a||!b)return null
      deltas.push(a.distanceTo(b))
    }
    return deltas
  }
  return {draw,load,lens,controls,renderer,camera,compareTips}
}
