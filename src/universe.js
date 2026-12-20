// A fictional star system. Distances, the autopilot and the map share this
// Cartesian frame (one unit = 100 km). The ship looks down -Z at yaw 0.
export const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
export const len=v=>Math.hypot(...v)
export const sub=(a,b)=>a.map((v,i)=>v-b[i])
export const add=(a,b,k=1)=>a.map((v,i)=>v+b[i]*k)
export const unit=v=>{const d=len(v)||1;return v.map(x=>x/d)}
export const dist=(a,b)=>len(sub(a,b))
export const forward=(yaw,pitch)=>[Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)]
export function look(v){return [Math.atan2(v[0],-v[2]),Math.atan2(v[1],Math.hypot(v[0],v[2]))]}
export function turn(from,to,k){return from+Math.atan2(Math.sin(to-from),Math.cos(to-from))*k}
export const colors=['#ff552d','#38cffe','#f2b94e','#98e9ba','#af88ff','#f8faff']
export const limit=4400
export const cruise=34, boost=104
export const worlds=[
  {id:'nereid',name:'ネレイド',type:'海洋惑星',p:[0,0,0],r:32,kind:0,color:'#328de4',light:'#a6ecff',ring:1,
   temp:18,day:'28 h',signal:'潮汐パルス',note:'藍色の海を横切る白い筋は、浅瀬に砕ける波。環の影が通り過ぎるたび、海中から短いパルスが返ってくる。'},
  {id:'luma',name:'ルマ',type:'岩石衛星',p:[-122,43,-146],r:12,kind:1,color:'#9894a6',light:'#ffead5',
   temp:-103,day:'11 d',signal:'氷の反射',note:'南極のクレーターの中に、星の光が届かない窪地を発見。底に積もった氷の層がレーダーに白く浮かぶ。'},
  {id:'cinder',name:'シンダー',type:'火山惑星',p:[-563,-68,-456],r:35,kind:2,color:'#e04b20',light:'#ffd57b',
   temp:684,day:'19 h',signal:'溶岩流',note:'夜側にも橙色の河が見える。地殻の裂け目から流れ出した溶岩が、平原を横切って海のように広がっている。'},
  {id:'solis',name:'ソリス',type:'恒星',p:[-826,265,176],r:95,kind:3,color:'#ff9237',light:'#fff2b7',
   temp:5360,day:'23 d',signal:'磁気ループ',note:'黒点の両端を巨大な光のアーチが結ぶ。磁力線に沿って上昇したプラズマが、光の雨になって表面に降り注ぐ。'},
  {id:'vesper',name:'ヴェスパー',type:'ガス惑星',p:[-426,142,736],r:67,kind:4,color:'#a77cdd',light:'#ffe4eb',ring:-1,
   temp:-127,day:'9 h',signal:'六角形の嵐',note:'北極の雲を縁取る六角形。中心には逆向きに回る小さな渦があり、周囲よりも数度だけ暖かい。'},
  {id:'glacies',name:'グラキエス',type:'氷惑星',p:[626,-122,-677],r:49,kind:1,color:'#4ac2e4',light:'#e5ffff',
   temp:-191,day:'42 h',signal:'間欠泉',note:'氷床の亀裂から吹き上がる水蒸気を検出。凍った地表の下では、今も塩分を含んだ海が動いている。'},
  {id:'elysium',name:'エリシウム',type:'緑の惑星',p:[855,160,392],r:45,kind:0,color:'#27b6a2',light:'#d7f6cf',
   temp:24,day:'32 h',signal:'酸素の変動',note:'赤道に沿う島々で、夜明けの数時間だけ大気中の酸素が増える。島の緑色と何か関係があるのかもしれない。'},
  {id:'aurelia',name:'アウレリア',type:'巨大ガス惑星',p:[-1580,-210,-866],r:106,kind:4,color:'#e29752',light:'#fff0c7',ring:1,
   temp:-98,day:'12 h',signal:'大気の共鳴',note:'琥珀色の雲の帯を、数千キロにわたる波が走る。波の間隔から、雲の下にあるジェット気流の速さを読み取れる。'},
  {id:'umbra',name:'アンブラ',type:'炭素惑星',p:[-1634,69,960],r:42,kind:2,color:'#724298',light:'#ec8cff',
   temp:-72,day:'64 h',signal:'結晶平原',note:'ほとんど光を返さない地表の一角で、紫色のきらめきが続く。鉱物の結晶が同じ向きに並んだ平原だ。'}
]
export const body=id=>worlds.find(w=>w.id===id)
export const inRange=(pos,w)=>dist(pos,w.p)<=w.r*4.2
export const surface=(pos,w)=>Math.max(0,dist(pos,w.p)-w.r)
export const nearest=pos=>worlds.reduce((a,b)=>surface(pos,a)<surface(pos,b)?a:b)
export const validPosition=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)&&len(p)<=limit+.01
export const validPose=s=>validPosition(s.p)&&Number.isFinite(s.yaw)&&Math.abs(s.yaw)<=Math.PI+.01&&Number.isFinite(s.pitch)&&Math.abs(s.pitch)<=1.56
export const home=()=>({p:[0,12,96],yaw:0,pitch:-.072,target:'nereid',route:null,book:{},ship:'Kestrel',color:0})
// Offset the shared starting formation by a few hull lengths.
export function spawn(slot){
  const s=home()
  s.p[0]=(slot%7-3)*1.9
  s.p[1]+=((slot/7|0)%5-2)*1.25
  s.yaw=look(sub(worlds[0].p,s.p))[0]
  return s
}
export function constrain(pos){
  let p=len(pos)>limit?add([0,0,0],unit(pos),limit):pos
  for(const w of worlds){
    const d=dist(w.p,p),min=w.r*(w.kind===3?1.55:1.18)
    if(d<min)p=add(w.p,d?sub(p,w.p):[0,0,1],d?min/d:min)
  }
  return p
}
export function pilot(s,dt,x,y,thrust){
  const yaw=s.yaw+x*dt*1.45
  s.yaw=Math.atan2(Math.sin(yaw),Math.cos(yaw))
  s.pitch=clamp(s.pitch+y*dt*1.22,-1.55,1.55)
  const desired=thrust>1?boost:thrust*cruise
  s.speed+=(desired-s.speed)*(1-Math.exp(-dt*(thrust===0?6:2.6)))
  if(Math.abs(s.speed)<.01)s.speed=0
  // Substep boosted approaches so a slow frame cannot tunnel through a moon.
  const steps=Math.max(1,Math.ceil(dt*Math.abs(s.speed)/3)),dir=forward(s.yaw,s.pitch)
  for(let i=0;i<steps;i++){
    const next=add(s.p,dir,s.speed*dt/steps)
    s.p=constrain(next)
    if(dist(s.p,next)>.001){s.speed=0;return false}
  }
  return true
}

// Build a clear, piecewise linear path around exclusion spheres. Store just
// start pose, destination and time. All clients reconstruct the route on load.
function pathFor(start,w){
  const end=add(w.p,unit(sub(start,w.p)),w.r*2.82)
  const points=[start,end]
  for(let i=0;i<points.length-1 && points.length<24;){
    const a=points[i],b=points[i+1],v=sub(b,a),n=len(v)
    let detour=null
    for(const o of worlds){
      if(n<.001)break
      const k=v.reduce((acc,x,j)=>acc+(o.p[j]-a[j])*x,0)/(n*n)
      if(k<=0||k>=1)continue
      const mid=add(a,v,k),d=dist(mid,o.p)
      if(d>=o.r*(o.kind===3?1.56:1.19))continue
      const side=d>.01?unit(sub(mid,o.p)):unit(Math.abs(v[1])<n*.9?[0,-v[2],v[1]]:[v[1],-v[0],0])
      detour=add(o.p,len(side)?side:[0,1,0],o.r*1.95)
      break
    }
    if(detour)points.splice(i+1,0,detour)
    else i++
  }
  return points
}
export function plan(s,id,now){
  const w=body(id),points=pathFor(s.p,w)
  const lengths=points.slice(1).map((p,i)=>dist(p,points[i]))
  const total=lengths.reduce((a,b)=>a+b,0)
  const duration=Math.round(1000*(6+total/37))
  return {id,points,lengths,total,start:now,end:now+duration,yaw:s.yaw,pitch:s.pitch}
}
export function locate(route,now){
  const {points,lengths,total,start,end,id}=route
  const t=clamp((now-start)/(end-start),0,1)
  const ease=t*t*(3-2*t)
  let remaining=ease*total,i=0
  while(i<lengths.length-1 && remaining>lengths[i])remaining-=lengths[i++]
  const p=constrain(add(points[i],sub(points[i+1],points[i]),remaining/(lengths[i]||1)))
  const aim=look(sub(body(id).p,p)),k=Math.min(1,(now-start)/1600)
  const yaw=turn(route.yaw,aim[0],clamp(k,0,1))
  return {p,yaw:Math.atan2(Math.sin(yaw),Math.cos(yaw)),pitch:clamp(turn(route.pitch,aim[1],clamp(k,0,1)),-1.55,1.55),
    speed:6*t*(1-t)*total*1000/(end-start),progress:ease,done:t===1}
}
export function resolve(s,now){
  if(!s.route)return s
  const {done,p,yaw,pitch}=locate(s.route,now)
  return {...s,p,yaw,pitch,route:done?null:s.route}
}
