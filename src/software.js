// Canvas projection for browsers without WebGL2. Flight, input, replay and
// ranking are identical. The cached hangar art comes from tools/bake.mjs.
import {asteroid} from './scene.js'
import {systemIndex,systems} from './sky.js'
import {HZ,WARP,clamp,duration,contact,zAt,random} from './flight.js'

function image(src){const img=new Image();img.src=src;return img}
function glow(ctx,x,y,r,color){
  const g=ctx.createRadialGradient(x,y,0,x,y,r)
  g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00')
  ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2)
}
const hex=c=>'#'+c.toString(16).padStart(6,'0')
function atmosphere(canvas,w,h,index) {
  const ctx=canvas.getContext('2d'),rng=random(31+index)
  ctx.fillStyle='#010209';ctx.fillRect(0,0,w,h)
  if(index>0){
    const [, ,tone,tone2]=systems[index]
    for(let i=0;i<380;i++){
      const x=rng(),y=.73-x*.54+(rng()+rng()-1)*.31
      glow(ctx,x*w,y*h,(.027+rng()**2*.31)*h,hex(i%3?tone2:tone)+'26')
    }
    if([2,3,5,6].includes(index)){
      const x=(index===3?.19:.76)*w,y=.257*h,r=.232*Math.min(h,w)
      ctx.save();ctx.translate(x,y)
      glow(ctx,0,0,r*1.25,hex(tone))
      const globe=ctx.createRadialGradient(r*.52,r*.41,.38*r,r*.21,r*.27,1.36*r)
      globe.addColorStop(0,'#030710');globe.addColorStop(.6,hex(tone2));globe.addColorStop(.93,hex(tone));globe.addColorStop(1,'#fff')
      ctx.fillStyle=globe;ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill()
      if(index===5)for(let j=0;j<20;j++){
        ctx.beginPath();ctx.ellipse(0,0,r*(1.52+j*.02),r*(.29+j*.007),-.34,0,Math.PI)
        ctx.strokeStyle='#adc9ff85';ctx.stroke()
      }
      ctx.restore()
    }
  }
  for(let i=0;i<1500;i++){
    const x=rng()*w,y=rng()*h,a=rng()**3
    ctx.fillStyle='rgba(182,218,255,'+(.1+.89*a)+')'
    ctx.fillRect(x,y,a+.64,a+.64)
    if(a>.93)glow(ctx,x,y,4,'#aed9ff77')
  }
}
function drawStone(ctx,points,x,y,size,angle) {
  const c=Math.cos(angle),s=Math.sin(angle),triangles=[]
  for(let i=0;i<points.length;i+=9){
    const vertices=[]
    for(let j=i;j<i+9;j+=3){
      const u=points[j]*c+points[j+2]*s,v=points[j+1],z=points[j+2]*c-points[j]*s
      vertices.push(u,v,z)
    }
    const [ax,ay,az,bx,by,bz,cx,cy,cz]=vertices
    const nz=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax)
    if(nz<=0)continue
    const nx=(by-ay)*(cz-az)-(bz-az)*(cy-ay),ny=(bz-az)*(cx-ax)-(bx-ax)*(cz-az)
    const shade=clamp((-nx*.59+ny*.74+nz*.22)/Math.hypot(nx,ny,nz),0,1)
    const l=45+shade*144
    triangles.push([az+bz+cz,ax,ay,bx,by,cx,cy,'rgb('+l+','+l+','+(l+13)+')'])
  }
  ctx.save();ctx.translate(x,y);ctx.scale(size,-size)
  ctx.lineWidth=1/size
  for(const [,a,b,c,d,e,f,color] of triangles.sort((a,b)=>a[0]-b[0])){
    ctx.fillStyle=ctx.strokeStyle=color
    ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(c,d);ctx.lineTo(e,f);ctx.closePath();ctx.fill();ctx.stroke()
  }
  ctx.restore()
}
export function software(canvas){
  const ctx=canvas.getContext('2d'),bg=document.createElement('canvas'),warn=document.querySelector('#warning')
  const craft=image('/kestrel.webp'),rng=random(37)
  const dots=Array.from({length:760},()=>[rng()*Math.PI*2,.08+rng()*.97,rng(),rng()])
  const rocks=Array.from({length:4},(_,i)=>asteroid(i+13,1).attributes.position.array)
  let key='',menu=null,last='',w,h
  return {soften(){},frame(f,t,sub,impact=-1){
    w=canvas.clientWidth;h=canvas.clientHeight
    const aspect=w/h,mobile=aspect<.94
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;key=last=''}
    warn.hidden=true
    if(!f){
      const img=mobile?'/hangar-mobile.webp':'/hangar.webp'
      if(img!==last){menu=image(img);last=img;key=''}
      if(!key&&menu.naturalWidth){
        ctx.fillStyle='#02050d';ctx.fillRect(0,0,w,h)
        const dh=w*menu.height/menu.width
        ctx.drawImage(menu,0,mobile?0:(h-dh)/2,w,dh)
        key='menu'
      }
      return
    }
    const s=f.sector,time=f.time+sub,wp=clamp((time-duration(s))/WARP,0,1)
    const warp=Math.sin(wp*Math.PI)**1.25, zone=systemIndex(s+(wp>.55?1:0))
    if(key!==zone) {
      bg.width=w;bg.height=h;atmosphere(bg,w,h,zone);key=zone;last=''
    }
    ctx.drawImage(bg,0,0)
    const half=Math.max(1.65,1.34/aspect)*(1+.34*warp),scale=h/(2*half)
    const horizon=h*(mobile?.4475:.5325)-.41*scale, cx=w*.5
    const px=cx+f.x*.81*scale,py=horizon+(.41-f.y*.8)*scale
    const clock=(f.tick+sub)/HZ
    for(let i=0;i<137+warp*620;i++){
      const [a,d,z,m]=dots[i],p=(z+clock*(.15+m*.1)+wp*2)%1
      const r=d*Math.min(w,h)*.09/(1.04-p),x=Math.cos(a)*r,y=Math.sin(a)*r
      if(i<51 && !wp){
        const size=clamp(.14*r*m,1,52)
        ctx.fillStyle=['#1f2634','#363849','#464553'][i%3]
        ctx.beginPath()
        for(let n=0;n<7;n++){
          const u=n*.898+a+t*.13
          ctx.lineTo(cx+x+Math.cos(u)*size,horizon+y+Math.sin(u)*size)
        }
        ctx.fill()
      }else{
        const mul=1+.056+warp*1.86
        ctx.beginPath();ctx.moveTo(cx+x,horizon+y);ctx.lineTo(cx+x*mul,horizon+y*mul)
        ctx.strokeStyle='rgba(143,210,255,'+(.16+m*.53)+')';ctx.stroke()
      }
    }
    if(wp)glow(ctx,cx,horizon,h*.66,'#74caff'+Math.round(warp*240).toString(16).padStart(2,'0'))
    else for(const a of f.rocks){
      const z=zAt(a,time)
      if(z>1.86)continue
      const k=scale*3.35/(3.35-z),x=cx+k*(a.x-.19*f.x),y=horizon-k*(a.y-.2*f.y-.41)
      drawStone(ctx,rocks[a.key%4],x,y,k*a.r,clock*.48+a.key%20)
      if(a.at-time<50&&a.at-time>2&&contact(a,f.x,f.y)){
        warn.style.cssText='left:'+x+'px;top:'+y+'px;width:'+Math.max(22,k*a.r*2.64)+'px'
        warn.hidden=false
      }
    }
    if(impact>=0)glow(ctx,px,py,scale*(.47+impact),'#ff8025'+Math.round(255*Math.max(0,1-impact)).toString(16).padStart(2,'0'))
    else if(craft.naturalWidth){
      ctx.save();ctx.translate(px,py);ctx.rotate(f.vx*7.5)
      const width=scale*(.415-.11*warp)
      ctx.drawImage(craft,-width*.5,-width*.31,width,width*.615)
      ctx.restore()
    }
    return {warp,wp}
  }}
}
