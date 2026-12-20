export function extend(t){
  function add(key,title,input){
    if(t[key])throw Error(key)
    t[key]={key,title,input,group:'第十一轮联合验证'}
  }
  for(const [key,title,z] of [['file11','枪排迎击',0],['flank11','枪排外侧',3.8],['screen11','前盾遮线',0]]){
    const input=structuredClone(t.runWall10.input)
    input.blue=[[1,0,-1.2],[1,0,0],[1,0,1.2],[2,5,-3],[2,5,3]]
    input.red=[[3,-25,z],[3,-25,z+1.5]]
    input.rules[1].rules.push({group:'bow',mode:'hold',at:[-4,0],cols:2,leash:0})
    if(key==='screen11'){
      input.blue.unshift([0,-1.4,0],[0,-1.4,1.2])
      input.rules[1].rules.push({group:'guard',mode:'hold',at:[1.4,-.6],cols:2,gap:1.2,leash:0})
    }
    add(key,title,input)
  }
  const x=structuredClone(t.front.input)
  x.ticks=150
  add('trade11','盾面与连续近战',x)
}
