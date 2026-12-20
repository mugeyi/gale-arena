export function closingCases(trials){
  const copy=(key,title,source,fn)=>{
    if(trials[key])throw Error(key)
    const input=structuredClone(trials[source].input)
    fn(input)
    trials[key]={key,title,input,group:'第八轮验收'}
  }
  copy('pinch','离弦前一步受击','drawHit',p=>p.blue[0][4].ready++)
  copy('twoRanks','两批弓手 · 错开松弦','lowVolley',p=>{
    p.red.forEach((a,i)=>a[4]={ready:i<2?1:11})
    p.ticks=52
  })
  copy('twoWaves','两批弓手 · 间隔六步','lowVolley',p=>{
    p.red.forEach((a,i)=>a[4]={ready:i<2?1:7})
    p.ticks=52
  })
  copy('oneLeft','齐射 · 残血目标','lowVolley',p=>p.blue[0][4].hp=12)
  copy('closeFiles','枪盾纵列 · 延长观察','packed',p=>p.ticks=620)
  copy('horseFront','迎面停驻的弓骑','charge',p=>p.blue[0][0]=4)
  copy('horseSide','侧向停驻的枪骑','charge',p=>p.blue[0]=[3,0,0,Math.PI/2])
  copy('horseAway','背向停驻的枪骑','charge',p=>p.blue[0]=[3,0,0,Math.PI])
  copy('crossRide','斜线对冲','opposed',p=>p.red[0][2]=.75)
}
