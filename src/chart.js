import {worlds,body,clamp,plan,surface,inRange,dist} from './universe.js'
import {random} from './flight.js'
const $=id=>document.getElementById(id)
export const km=d=>Math.round(d*100).toLocaleString('en-US')+' km'
export function orb(w,element=document.createElement('i')){
  element.className='orb'+(w.ring?' ring':'')
  element.style.setProperty('--light',w.light)
  element.style.setProperty('--c',w.color)
  return element
}
export function chart(state,select,now,peers,faceShip){
  const canvas=$('grid'),ctx=canvas.getContext('2d')
  const buttons=new Map()
  // An inset for Luma keeps the moon selectable beside Nereid on small screens.
  const coords=new Map()
  let choice
  for(const w of worlds){
    const item=document.createElement('button'),text=document.createElement('span'),dot=orb(w)
    item.className='pinBody';item.dataset.id=w.id
    dot.style.setProperty('--sz',(Math.round(10+Math.sqrt(w.r)*1.95))+'px')
    text.textContent=w.name
    item.append(dot,text)
    item.onclick=()=>{pick(w.id);select(w.id)}
    $('orbs').append(item);buttons.set(w.id,item)
  }
  const point=(p,w,h)=>[w*(.125+(p[0]+1660)*.76/2520),h*(.125+(p[2]+895)*.716/1880)]
  function draw(){
    const s=state(),w=canvas.clientWidth,h=canvas.clientHeight
    if(!s||!w||!h||!choice)return
    const scale=Math.min(devicePixelRatio,2)
    if(canvas.width!==Math.round(w*scale)||canvas.height!==Math.round(h*scale)){
      canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale)
    }
    ctx.setTransform(scale,0,0,scale,0,0)
    ctx.clearRect(0,0,w,h)
    const rng=random(83)
    for(let i=0;i<440;i++){
      ctx.fillStyle='rgba(179,215,255,'+rng()*.56+')'
      const size=rng()*1.35;ctx.fillRect(rng()*w,rng()*h,size,size)
    }
    const [cx,cy]=point(worlds[3].p,w,h)
    ctx.strokeStyle='#a6ddff22';ctx.lineWidth=.8
    for(const b of worlds){
      let [x,y]=point(b.p,w,h)
      if(b.id==='luma'){x=w*.627;y=h*.17}
      if(b.id==='cinder'){x=w*.392;y=h*.241}
      if(b.id==='nereid'){x=w*.645;y=h*.456}
      if(h<270&&b.id==='cinder'){x=w*.308;y=h*.153}
      if(h<270&&b.id==='luma'){x=w*.564;y=h*.12}
      if(h<270&&b.id==='elysium'){x=w*.864;y=h*.65}
      const pin=buttons.get(b.id)
      x=clamp(x,34,w-34);y=clamp(y,20,h-39)
      pin.style.left=x+'px';pin.style.top=y+'px'
      coords.set(b.id,[x,y])
      if(b.kind===3||b.id==='luma')continue
      const a=w/h*.746,r=Math.hypot(x-cx,(y-cy)*a)
      ctx.beginPath();ctx.ellipse(cx,cy,r,r/a,0,0,Math.PI*2);ctx.stroke()
    }
    const position=p=>{
      let [x,y]=point(p,w,h)
      for(const b of worlds){
        const delta=dist(p,b.p),near=1-clamp((delta-3*b.r)/132,0,1)
        if(!near)continue
        const [mx,my]=coords.get(b.id)
        let angle=Math.atan2(p[2]-b.p[2],p[0]-b.p[0])
        if(angle>.67&&angle<2.47)angle=angle<1.57?.57:2.57
        x+=(mx+Math.cos(angle)*31-x)*near;y+=(my+Math.sin(angle)*31-y)*near
      }
      return [clamp(x,10,w-10),clamp(y,10,h-10)]
    }
    const [x,y]=position(s.p),[tx,ty]=coords.get(choice.id)
    ctx.beginPath();ctx.setLineDash([4,4]);ctx.strokeStyle='#97f7ffbf';ctx.lineWidth=1.25
    ctx.moveTo(x,y);ctx.lineTo(tx,ty);ctx.stroke();ctx.setLineDash([])
    $('mapShip').style.left=x+'px';$('mapShip').style.top=y+'px'
    $('mapShip').firstElementChild.style.transform='rotate('+s.yaw+'rad)'
    const list=$('fleetList')
    for(const b of [...list.children])if(!peers.has(b.dataset.key))b.remove()
    for(const [id,peer] of peers){
      if(!peer.p)continue
      if(!peer.button?.isConnected){
        const b=document.createElement('button')
        b.className='lineBtn';b.dataset.key=id
        b.innerHTML='<svg><use href="#target"/></svg><b></b><small></small>'
        b.querySelector('b').textContent=peer.name
        b.onclick=()=>faceShip(id)
        list.append(b);peer.button=b
      }
      peer.button.lastElementChild.textContent=km(dist(s.p,peer.p))+'  ·  機首を向ける'
      const [px,py]=position(peer.p)
      ctx.fillStyle='#87ffcb';ctx.beginPath();ctx.arc(px,py,3.5,0,Math.PI*2);ctx.fill()
      ctx.font='11px system-ui';ctx.fillText(peer.name,clamp(px+6,5,w-86),py-7,80)
    }
    const isNear=inRange(s.p,choice)&&!s.route
    const arrived=isNear&&s.book[choice.id]
    const active=s.route?.id===choice.id
    const eta=active?s.route.end-now():plan(s,choice.id,0).end
    $('mapRange').textContent=km(surface(s.p,choice))+'  ·  '+(isNear?'観測圏内':(active?'残り ':'約 ')+Math.max(0,Math.ceil(eta/1000))+' 秒')
    $('go').textContent=active?'航行画面へ':arrived?'観測記録を開く':isNear?'スキャン':'自動航行を開始'
    $('go').dataset.act=active?'resume':arrived?'log':isNear?'scan':'course'
  }
  function pick(id){
    choice=body(id)
    const s=state()
    for(const [key,pin] of buttons){
      pin.classList.toggle('selected',key===id)
      pin.setAttribute('aria-pressed',key===id)
    }
    orb(choice,$('mapPlanet'))
    $('mapType').textContent=choice.type+'  ·  '+(s.book[id]?'観測済み':'未観測')
    $('mapName').textContent=choice.name
    draw()
  }
  return {pick,draw}
}
export function journal(s,view,select){
  const area=$('observations')
  area.replaceChildren()
  const ids=Object.keys(s.book).sort((a,b)=>s.book[b]-s.book[a])
  $('fill').style.width=ids.length/worlds.length*100+'%'
  if(!ids.length){
    const empty=document.createElement('p')
    empty.className='empty'
    empty.textContent='まだ観測記録がありません。最初の星をスキャンしてみよう。'
    area.append(empty)
  }
  ids.forEach((id,i)=>{
    const w=body(id),details=document.createElement('details'),head=document.createElement('summary')
    const title=document.createElement('div'),time=document.createElement('small')
    title.textContent=w.name
    time.textContent=w.type+'  ·  '+new Date(s.book[id]).toLocaleString('ja-JP',{dateStyle:'medium',timeStyle:'short'})
    title.append(time);head.append(orb(w),title)
    const signal=document.createElement('h3'),copy=document.createElement('p'),facts=document.createElement('p')
    signal.textContent=w.signal;copy.textContent=w.note
    facts.className='facts';facts.textContent='直径 '+km(2*w.r)+'   /   '+w.temp+' °C   /   自転 '+w.day
    const btn=document.createElement('button');btn.className='lineBtn';btn.textContent='星図で見る'
    btn.onclick=()=>select(id)
    details.append(head,signal,copy,facts,btn)
    details.open=view?view===id:i===0
    area.append(details)
    if(view===id&&i>0)area.prepend(details)
  })
}
