import assert from 'node:assert/strict'
import {segment,sweep,disk,add,sub,len,unit,dot} from './geometry.js'
import {interval,hits} from './judge.js'
import {classify} from './edge.js'
import {gear,Sculpt} from '../../art.js'

export function tests(){
  const checks=[]
  const ok=(title,x)=>{assert(x,title);checks.push(title)}
  const line=(a,b=a,r=.05,part='blade')=>segment(a,b,r,part)
  const body=(x,z=0,h=1)=>line([x,h-.4,z],[x,h+.4,z],.23,'body')
  const stationary=(a,b)=>sweep(a,a,b,b)
  const sword=z=>line([0,1,z],[1,1,z])
  const v=body(.5)
  ok('mid-blade contact with both endpoints clear',stationary(sword(0),v)&&!stationary(line([1,1,0]),v)&&!stationary(line([0,1,0]),v))
  ok('endpoint frames both clear',!stationary(sword(-1),v)&&!stationary(sword(1),v))
  const crossing=sweep(sword(-1),sword(1),v,v)
  ok('continuous sweep between samples',Math.abs(crossing.t-.36)<.00002)
  const cross=sweep(sword(-1),sword(1),body(.5,1),body(.5,-1))
  ok('opposing motion',Math.abs(cross.t-.43)<.00002)
  ok('co-moving separation',!sweep(sword(-1),sword(1),body(.5,0),body(.5,2)))
  ok('vertical clearance',!stationary(sword(0),body(.5,0,2)))
  ok('point exactly touching',stationary(sword(0),body(.5,.28)))
  ok('one tenth millimetre outside',!stationary(sword(0),body(.5,.2801)))
  ok('one tenth millimetre inside',stationary(sword(0),body(.5,.2799)))
  ok('finite segment behind root',!stationary(sword(0),body(-.32)))
  const target={id:7,idx:0,friend:false,face:1,toward:1,body:v}
  const wall=disk([[.25,1,0],[.25,2,0],[-.75,1,0]])
  const test=(parts,receivers,forward=true)=>{
    const f={t:0,parts,receivers}
    const {best,passive}=interval({target:7,w:0},f,f,forward,0)
    return (best??passive)?.code??'miss'
  }
  const shield=(face,toward=1)=>test([sword(0)],[{...target,shield:wall,face,toward}])
  ok('front shield wins body tie',shield(1)==='shield')
  ok('side guard',shield(0)==='body')
  ok('back guard',shield(-1)==='body')
  ok('shield normal away',shield(1,-1)==='body')
  ok('guard threshold open',shield(.31)==='body'&&shield(.31001)==='shield')
  ok('above rim',test([line([0,1.6,0],[1,1.6,0])],[{...target,shield:wall}])==='body')
  const shaft=line([0,1,0],[1,1,0],.019,'shaft'),point=line([1,1,0],[1.2,1,0],.032,'point')
  const long=[shaft,point],far={...target,body:body(1.25)}
  ok('shaft alone is passive',test(long,[target])==='shaft')
  ok('extending point',test(long,[far])==='body')
  ok('retraction rejected',test(long,[far],false)==='retract')
  const ally={...target,id:2,friend:true}
  ok('friendly in front',test(long,[far,ally])==='ally')
  ok('open shoulder',test(long,[{...ally,body:body(.5,.65)},far])==='body')
  ok('intervening enemy',test(long,[far,{...ally,friend:false}])==='screen')
  ok('stable priority',test(long,[ally,far])===test(long,[far,ally]))
  ok('no damage outside intended target',!['ally','screen','retract','shaft','miss','cancel','dead'].some(code=>hits({code})))

  // Straight sword. Use synthetic material velocities and independent
  // contact normals so a high-speed flat slap cannot pass as a cut.
  const classifyMotion=(edge,velocity,normal=unit(velocity),f=.6)=>classify([1,0,0],edge,velocity,normal,f)
  const z=[0,0,1],down=[0,-1,0]
  const positive=classifyMotion(z,[0,0,4]),back=classifyMotion(z,[0,0,-4])
  ok('positive edge horizontal',positive.type==='trueEdge'&&positive.form==='横斩')
  ok('negative edge return',back.type==='falseEdge'&&back.form==='横斩')
  ok('vertical chop',classifyMotion(down,[0,-4,0]).form==='下劈')
  ok('diagonal down',classifyMotion([0,-1,1],[0,-4,4]).form==='斜下斩')
  ok('lateral flat impact',classifyMotion(z,[0,-9,0]).type==='flat')
  ok('edge leads but side touches',classifyMotion(z,[0,-1,5],down).type==='flat')
  ok('point thrust',classifyMotion(z,[6,0,0],[1,0,0],1).type==='thrust')
  ok('axial motion at mid blade is not thrust',classifyMotion(z,[6,0,0]).type==='slide')
  ok('tip pulled away',classifyMotion(z,[-6,0,0],[1,0,0],1).type!=='thrust')
  ok('near stationary',classifyMotion(z,[0,0,.1]).type==='slow')
  const sequence=[4,1,0,-1,-4].map(v=>classifyMotion(z,[0,0,v]).type)
  ok('separate reversal phases',sequence.join()==='trueEdge,trueEdge,slow,falseEdge,falseEdge')
  // End-to-end sweeps against the same capsule. Each leg sweeps the
  // whole edge. These are geometric probes, not additional attacks.
  const passes=[]
  for(const direction of [1,-1]){
    const v=[0,0,4*direction]
    const h=sweep(sword(-direction),sword(direction),body(.55),body(.55))
    const face=classifyMotion(z,v,h.normal,h.source)
    const side=classifyMotion(down,v,h.normal,h.source)
    passes.push({f:h.source,t:h.t,edge:face.type,rotated:side.type})
  }
  ok('two cuts contact opposite bevels',passes[0].edge==='trueEdge'&&passes[1].edge==='falseEdge')
  ok('identical paths with blade rolled by 90 degrees',passes.every(p=>p.rotated==='flat'))
  const pointStart=line([0,1,0],[1,1,0]),pointEnd=line([.8,1,0],[1.8,1,0])
  const advance=sweep(pointStart,pointEnd,body(1.5),body(1.5))
  ok('thrust meets at the tip',classifyMotion(z,[6,0,0],advance.normal,advance.source).type==='thrust')
  const lengths=[]
  for(const k of [0,5]){
    const model=new Sculpt(true)
    gear(model,k,1)
    const axis=unit([.152,.933,0]),edge=unit([.933,-.152,0])
    const points=[]
    for(let i=0;i<model.p.length;i+=3)points.push(model.p.slice(i,i+3))
    const tip=[.152,.933,0]
    const gap=Math.min(...points.map(p=>len(sub(p,tip))))
    ok('gear'+k+'1 tip already seated',gap<.001)
    const sections=[]
    for(const h of [.206,.535,.755,.863]){
      const row=points.filter(p=>Math.abs(dot(p,axis)-h)<.00005)
      const width=Math.max(...row.map(p=>dot(p,edge)))
      const lo=Math.min(...row.map(p=>dot(p,edge)))
      ok('paired bevels gear'+k+'1 at '+h,width>.01&&Math.abs(width+lo)<1e-6&&
        row.every(p=>Math.abs(dot(p,edge))<width-.00001||Math.abs(p[2])<1e-6))
      sections.push([h,lo,width,Math.max(...row.map(p=>p[2]))])
    }
    lengths.push({k,gap,sections})
  }
  return {checks,sequence,passes,lengths}
}
if(import.meta.main)console.log(tests())
