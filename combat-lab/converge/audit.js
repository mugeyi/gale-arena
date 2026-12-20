import assert from 'node:assert/strict'
const count=(o,k)=>o[k]=(o[k]??0)+1
export function follow(){
  const life=[0,0,0,0,0,0],last=new Map(),anti=new Map()
  const counters={life,charge:{},repeat:0,obstruct:0,drawLost:0,breaks:{},edge:{},swaps:0,delayed:0}
  function before(b){
    for(const u of b.units)if(u.hp>0)life[u.k]++
  }
  function after(b){
    if(!b.trial?.closing)return
    for(const u of b.units)if(u.blockedBy?.last===b.tick)counters.delayed++
  }
  function finish(notes,events,b){
    for(const n of notes){
      if(n.mode==='charge')count(counters.charge,n.code)
      if(n.mode==='shoot'&&n.code==='lost')counters.drawLost++
      if(n.code==='wait')assert(n.tick<n.until&&n.until<=n.tick+20)
      if(n.code==='break'){
        count(counters.breaks,n.mode)
        assert(n.tick>=(anti.get(n.id)??0))
        anti.set(n.id,n.protect)
        if(b.trial?.balance?.commit&&n.mode==='shoot')assert(n.tick!==n.end-1||n.amount>=24)
      }
      if(n.hit?.edge){
        count(counters.edge,n.hit.edge.type)
        if(n.factor===1&&b.trial?.closing)assert(n.hit.edge.trustworthy&&!n.hit.initial)
      }
      if(!n.hit||n.balance||n.mode==='shoot')continue
      const prior=last.get(n.id)
      if(n.code==='ally'||n.code==='screen'){
        counters.obstruct++
        if(n.code===prior?.code&&prior.target===n.target&&n.hit.who===prior.hit.who)counters.repeat++
      }
      last.set(n.id,n)
    }
    counters.swaps=events.filter(e=>e[1]==='draw-sword').length
    return counters
  }
  return {before,after,finish}
}
