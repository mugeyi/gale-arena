import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {hash,run,meta,out} from './where.mjs'
const save=out('first')
const rows=[],recovery={},special={}
for(const dir of process.argv.slice(3)){
  const data=JSON.parse(readFileSync(join(dir,'series.json')))
  assert.equal(data.build,meta.build)
  for(const row of data.rows){
    const detail={}
    for(const key of ['K','L11']){
      const r=run(row.input,key)
      const ref=row.branches[key]
      assert.equal(hash(r.report),ref.hash)
      assert.equal(hash(r.notes),ref.notes)
      const initial=r.tape.seek(0)
      const first=r.notes.find(n=>n.id===0&&['prepare','start'].includes(n.code))
      const end=first&&r.notes.find(n=>!n.balance&&n.id===0&&n.start===first.start&&!['prepare','start','align','lock','measure','aim'].includes(n.code))
      detail[key]=end&&{start:first.start,end:first.end,clip:first.clip,key:first.key,mode:end.mode,code:end.code,tick:end.tick,hit:end.hit}
      if(key==='K')continue
      for(const n of r.notes.filter(n=>n.code==='recover')){
        const h=r.notes.find(q=>q.id===n.id&&q.tick===n.tick&&q.hit&&!q.balance)
        const u=initial.units[n.id]
        const tag=n.reason
        const m=recovery[tag]??={count:0,saved:0,base:0,roles:{}}
        m.count++;m.saved+=n.was-n.ready;m.base+=n.was-n.start
        m.roles[u.k]=(m.roles[u.k]??0)+1
        assert(h&&h.start===n.start&&h.end===n.end&&h.mode!=='charge'&&h.mode!=='shoot')
        assert(!h.hit.initial||n.ready===n.was)
        assert(n.ready>=n.end+15&&n.ready<=n.was)
        assert.equal(n.ready,Math.min(n.was,Math.max(n.end+15,n.start+Math.round((n.was-n.start)*n.rate))))
        assert(!r.notes.some(q=>q.id===n.id&&q.tick>n.tick&&q.tick<n.ready&&['start','prepare'].includes(q.code)))
      }
      if(['trade11','captains','file11','screen11','runWall10','solo10','turnWall','march10','flank11'].includes(row.id)){
        special[row.id]=r.notes.filter(n=>['recover','support','wall','denied'].includes(n.code))
      }
    }
    const same=hash(detail)===hash({K:detail.K,L11:detail.K})
    rows.push({id:row.id,mode:data.mode,detail,same,sameEvents:row.branches.K.signatures.events===row.branches.L11.signatures.events})
  }
}
save('first.json',{rows,recovery,special})
console.log(rows.length,rows.filter(r=>r.mode==='matrix'&&!r.same).map(r=>r.id),recovery)
