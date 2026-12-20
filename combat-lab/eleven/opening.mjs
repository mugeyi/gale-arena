import {meeting} from './layout.mjs'
import {single} from './review.mjs'
import {out} from './where.mjs'
const save=out('opening'),rows=[]
for(const size of [34,60,100])for(const [lead,open] of [[true,false],[true,true],[false,false]]){
  const input={...meeting(size,17,lead,open),ticks:425}
  const branches={}
  for(const k of ['K','L11']){
    const r=branches[k]=single(input,k)
    const contacts=r.charges.filter(c=>c.t<450)
    console.log(size,lead,open,k,r.stats.flags.wall??0,r.stats.flags.denied??0,contacts.map(c=>c.k+'-'+c.out).join(','))
  }
  rows.push({input,branches})
}
save('open.json',{rows})
