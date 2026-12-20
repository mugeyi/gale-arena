export function scenarios(t){
  function make(key,title,from){
    const input=structuredClone(t[from].input)
    t[key]={key,title,input,group:'第九轮联合验收'}
    return input
  }
  const a=make('shutLine','近友封线 · 收弓','loftLine')
  a.red[0][1]=1.35;a.ticks=90
  make('freeLine','同距侧让 · 放箭','shutLine').red[0][2]=1.34
  const p=make('pairWall','双人正面列枪','checked')
  p.blue=[[1,0,.60],[1,0,-.60]]
  p.red[0][2]=.60
  p.rules[1].rules[1].cols=2
  const single=make('oneWall','单人持枪','pairWall')
  single.blue=[[1,0,0]];single.red[0][2]=0;single.rules[1].rules[1].cols=1
  make('turnWall','双人背向','pairWall').red=[[3,25,.6,Math.PI]]
  const c=make('columnRide','双列骑队 · 同向','charge')
  c.red=[[3,-25,0],[3,-26.7,0],[3,-25,1.8],[3,-26.7,1.8]]
  c.blue=[[0,0,0],[0,0,1.8]]
  const r=make('apartRide','骑队并列 · 散开','columnRide')
  r.red=[[3,-25,0],[3,-25,2.6]]
  r.blue[1][2]=2.6
}
