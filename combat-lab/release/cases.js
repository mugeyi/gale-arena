import {pair} from '../joint/fixtures.js'
export function extend(t){
  function add(key,title,input){
    if(t[key])throw Error(key)
    t[key]={key,title,input,group:'第十轮复验'}
  }
  const bash=pair(0,1,1.04,{}, {},20)
  for(let i=0;i<5;i++)bash.red.unshift([0,-46,14+i*2])
  add('bash10','盾击 · 分段首触',bash)
  const pike=pair(1,1,2.50,{}, {},20)
  for(let i=0;i<2;i++)pike.red.unshift([0,-46,14+i*2])
  add('thrust10','长枪 09 · 分段首触',pike)
  const line=structuredClone(t.checked.input)
  line.rules[1].rules[1]={group:'pike',mode:'attack'}
  add('runWall10','行进中整队迎骑',line)
  const alone=structuredClone(line)
  alone.blue=[[1,0,0]]
  add('solo10','单兵行进对照',alone)
  const march=structuredClone(line)
  march.rules[1].rules[1]={group:'pike',mode:'move',at:[-9,0],face:0}
  add('march10','移动命令对照',march)
}
