const canvas=document.querySelector('canvas'), ctx=canvas.getContext('2d')
const photo=new Image()
const source='ee00eb3dd39f6bff4d6d955cff15a057.jpg'
// Annotation coordinates refer to a 360 x 640 overview of the entire source.
// Three continuous street corridors, indexed from the near edge to the far edge.
const rows=[
 [[62,480],[168,480],[272,480]],
 [[76,422],[166,422],[259,422]],
 [[84,389],[164,389],[249,389]],
 [[96,343],[164,343],[235,343]],
 [[109,304],[164,304],[222,304]],
 [[122,244],[164,244],[208,244]],
 [[135,187],[164,187],[194,187]],
 [[145,144],[164,144],[183,144]],
 [[152,103],[164,103],[176,103]]
]
const nodes=rows.flat()
const far=(rows.length-1)*3
const near=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t)
let view,pos=nodes[0],path=[],distance=0,total=0,elapsed=0,trail=[],ready=false,last=0
function resize(){
 const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(devicePixelRatio,2)
 canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
 // Frame the playable streets while excluding the source application's controls.
 // Scale the portrait frame as one unit; preview uses the same source rectangle.
 const sy=h/382,sx=Math.min(sy/1.219,w/228)
 view={sx,sy,x:w/2-164*sx,y:-101*sy,dpr}

}
function screen(p){return [p[0]*view.sx+view.x,p[1]*view.sy+view.y]}
function length(points){return points.slice(1).reduce((sum,p,i)=>sum+near(points[i],p),0)}
function start(points){
 path=points.filter((p,i)=>!i||near(p,points[i-1])>.001)
 if(path.length<2){path=[];return}
 total=length(path);distance=elapsed=0;pos=path[0];trail=[]
 actions.hidden=true;hint.textContent=''
}
function stroke(points,color,width){
 if(!points.length)return
 ctx.beginPath()
 points.forEach((p,i)=>ctx[i?'lineTo':'moveTo'](...screen(p)))
 ctx.lineWidth=width;ctx.strokeStyle=color;ctx.lineCap='round';ctx.stroke()
}
function frame(now){
 const dt=Math.min(.05,(now-last)/1000);last=now
 const {dpr}=view
 ctx.setTransform(dpr,0,0,dpr,0,0)
 ctx.drawImage(photo,view.x,view.y,360*view.sx,640*view.sy)
 if(path.length){
  elapsed+=dt
  distance=Math.min(total,distance+dt*54*Math.min(1,elapsed/.2))
  let left=distance
  for(let i=1;i<path.length;i++){
   const n=near(path[i-1],path[i])
   pos=mix(path[i-1],path[i],Math.min(1,left/n))
   if(left<=n)break
   left-=n
  }
  if(distance<total||!trail.length||near(trail.at(-1).p,pos)>.001)trail.push({p:pos,time:now})
 }
 trail=trail.filter(s=>now-s.time<400)
 function visible(p){
  // Foreground tree canopy beside the middle north-south street.
  return !(((p[0]-165)/3.4)**2+((p[1]-408)/4.5)**2<1)
 }
 for(let i=1;i<trail.length;i++){
  const s=trail[i],alpha=Math.max(0,1-(now-s.time)/400)
  if(!visible(s.p)||!visible(trail[i-1].p))continue
  stroke([trail[i-1].p,s.p],'rgba(255,117,25,'+alpha*.55+')',5)
  stroke([trail[i-1].p,s.p],'rgba(255,207,80,'+alpha+')',2)
 }
 if(visible(pos)){
  const [x,y]=screen(pos),r=path.length?8:4
  const glow=ctx.createRadialGradient(x,y,0,x,y,r)
  glow.addColorStop(0,'#fffbe0');glow.addColorStop(.2,'#ffdf79');glow.addColorStop(1,'#ff990000')
  ctx.fillStyle=glow;ctx.fillRect(x-r,y-r,2*r,2*r)
 }

 if(path.length&&distance===total&&!trail.length){
  path=[];showActions()
  try{localStorage.setItem('la-demo','1')}catch{}

 }
 requestAnimationFrame(frame)
}

const planner=document.querySelector('#planner')
const mini=document.querySelector('#map')
const colors=['#ffda75','#83d9ff','#f9a4de']
let origin=null, options=[], selected=-1, charging=false
function showActions(){
 actions.hidden=false
 hint.textContent='点「自选路线」，从城市底部出发'
}
function alternatives(a,b){
 // Change corridors on the marked near and far cross streets.
 return [0,1,2].map(lane=>{
  const ids=[a,3+a]
  function cross(row,from,to){
   for(let col=from;col!==to;){
    col+=Math.sign(to-col)
    ids.push(row*3+col)
   }
  }
  cross(1,a,lane)
  for(let row=2;row<rows.length-2;row++)ids.push(row*3+lane)
  const junction=rows.length-2
  ids.push(junction*3+lane)
  cross(junction,lane,b-far)
  ids.push(b)
  return ids
 })

}
function highlight(i){
 if(charging)return
 selected=i
 render()
}
function render(){
 const width=canvas.clientWidth/view.sx
 mini.setAttribute('viewBox',[164-width/2,101,width,382].join(' '))
 mini.innerHTML='<image href="'+source+'" width="360" height="640" preserveAspectRatio="none"/>'
 function element(tag,attrs){
  const el=document.createElementNS('http://www.w3.org/2000/svg',tag)
  Object.entries(attrs).forEach(([key,value])=>el.setAttribute(key,value))
  mini.append(el)
  return el
 }
 const ordered=options.map((ids,i)=>({ids,i})).sort((a,b)=>(a.i===selected)-(b.i===selected))
 for(const {ids,i} of ordered){
  const line=element('polyline',{points:ids.map(id=>nodes[id].join(',')).join(' '),fill:'none',stroke:colors[i],'stroke-width':i===selected?2:1,'stroke-opacity':selected<0||selected===i?1:.55,'stroke-linejoin':'round'})
  line.onclick=()=>highlight(i)
 }
 nodes.forEach(([cx,cy],id)=>{
  if(id>=3&&id<far)return
  if(origin===null&&id>=far||origin!==null&&id<3&&id!==origin)return
  element('circle',{cx,cy,r:id===origin?3:2.5,fill:id===origin?'#ffce52':'white',stroke:'#17232b','stroke-width':.6})
  if(options.length||id===origin)return
  element('circle',{cx,cy,r:6,fill:'transparent'}).onclick=()=>{
   if(origin===null)origin=id
   else if(id!==origin)options=alternatives(origin,id)
   render()
  }
 })
 step.textContent=origin===null?'点底部入口选择起点':!options.length?'点顶部出口选择终点':selected<0?'点选想走的路线':'轻触闪电出发'
 choices.replaceChildren()
 options.forEach((ids,i)=>{
  const button=document.createElement('button')
  button.textContent='路线 '+(i+1)
  button.style.borderColor=colors[i]
  button.setAttribute('aria-pressed',String(selected===i))
  button.onclick=()=>highlight(i)
  choices.append(button)
 })
 bolt.disabled=selected<0||charging
}
choose.onclick=()=>{
 origin=null;options=[];selected=-1;charging=false
 bolt.classList.remove('charging');render();planner.showModal()
}
document.querySelector('#close').onclick=()=>{if(!charging)planner.close()}
planner.oncancel=e=>{if(charging)e.preventDefault()}
bolt.onclick=()=>{
 if(charging||selected<0)return
 charging=true;bolt.disabled=true;bolt.classList.add('charging')
 const points=options[selected].map(i=>nodes[i])
 setTimeout(()=>{planner.close();start(points)},250)
}
random.onclick=()=>{
 const a=Math.floor(Math.random()*3)
 const b=far+Math.floor(Math.random()*3)
 const routes=alternatives(a,b)
 start(routes[Math.floor(Math.random()*routes.length)].map(i=>nodes[i]))
}
photo.onload=()=>{
 ready=true;resize();showActions()
 let demo=true
 try{demo=!localStorage.getItem('la-demo')}catch{}
 if(demo)random.onclick()
 requestAnimationFrame(frame)
}
photo.onerror=()=>{hint.textContent='城市底片加载失败';retry.hidden=false}
retry.onclick=()=>{retry.hidden=true;photo.src=source}
window.addEventListener('resize',()=>{resize();if(planner.open)render()})
photo.src=source

