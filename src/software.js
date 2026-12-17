// Canvas projection for browsers without WebGL2. Flight, input, replay and
// ranking are identical. The cached hangar art comes from tools/bake.mjs.
import {asteroid} from './scene.js'
import {systemIndex,systems} from './sky.js'
import {HZ,clamp,contact,zAt,random,spinAt} from './flight.js'
import {Euler,Matrix4} from 'three'
import {salvageMeshes,orientation} from './salvage.js'
import {perspective,warningFor} from './camera.js'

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
// Use the same silhouettes, angular motion and camera as WebGL. Paint the
// lower-detail triangles back to front, using a local orthographic projection.
const rotation=new Matrix4(),euler=new Euler()
function drawSolid(ctx,geometry,x,y,size,a,time,tau) {
  const rock=a.kind==='rock',triangles=[]
  if(rock)euler.set(a.key%89+tau*.36,a.key%21+tau*.58,tau*.18,'XYZ')
  else{
    const {pitch,yaw}=orientation(a,tau)
    euler.set(pitch,yaw,spinAt(a,time),'ZXY')
  }
  const m=rotation.makeRotationFromEuler(euler).elements
  const points=geometry.attributes.position.array,color=geometry.attributes.color.array
  for(let i=0;i<points.length;i+=9){
    const vertices=[]
    for(let j=i;j<i+9;j+=3){
      const u=points[j],v=points[j+1],z=points[j+2]
      vertices.push(m[0]*u+m[4]*v+m[8]*z,m[1]*u+m[5]*v+m[9]*z,m[2]*u+m[6]*v+m[10]*z)
    }
    const [ax,ay,az,bx,by,bz,cx,cy,cz]=vertices
    const nz=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax)
    if(nz<=0)continue
    const nx=(by-ay)*(cz-az)-(bz-az)*(cy-ay),ny=(bz-az)*(cx-ax)-(bx-ax)*(cz-az)
    const shade=clamp((-nx*.59+ny*.74+nz*.22)/Math.hypot(nx,ny,nz),0,1)
    const l=rock?50+shade*161:143+shade*132
    const rgb='rgb('+[0,1,2].map(j=>Math.round(l*Math.sqrt(color[i+j]))+(j===2?11:0)).join(',')+')'
    triangles.push([az+bz+cz,ax,ay,bx,by,cx,cy,rgb])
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
  const rocks=Array.from({length:4},(_,i)=>asteroid(410+i*7,1))
  const salvage=salvageMeshes(true)
  let key='',menu=null,last='',w,h
  return {soften(){},frame(f,t,sub,impact=-1,pilot=false,reduced=false){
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
    const lens=perspective(f,sub,aspect,pilot,reduced)
    const {time,wp,warp,speed,flow,roll}=lens
    const zone=systemIndex(f.sector+(wp>.55?1:0))
    if(key!==zone) {
      bg.width=w;bg.height=h;atmosphere(bg,w,h,zone);key=zone;last=''
    }
    ctx.drawImage(bg,0,0)
    const focal=h/(2*lens.lens),scale=focal/lens.z
    const horizon=h*lens.center,cx=w*.5
    const px=pilot?cx:cx+(f.x-lens.x)*scale,py=pilot?horizon:horizon+(lens.y-f.y)*scale
    const clock=(f.tick+sub)/HZ
    ctx.save();ctx.translate(cx,horizon);ctx.rotate(roll)
    for(let i=0;i<Math.min(dots.length,171+speed*42+warp*580);i++){
      const [a,d,z,m]=dots[i],p=(z+flow*(.15+m*.1)+wp*2)%1
      const r=d*Math.min(w,h)*.09/(1.04-p),x=Math.cos(a)*r,y=Math.sin(a)*r
      if(i<51 && !wp && r>Math.min(w,h)*.22){
        const size=clamp(.14*r*m,1,52)
        ctx.fillStyle=['#1f2634','#363849','#464553'][i%3]
        ctx.beginPath()
        for(let n=0;n<7;n++){
          const u=n*.898+a+t*.13
          ctx.lineTo(x+Math.cos(u)*size,y+Math.sin(u)*size)
        }
        ctx.fill()
      }else{
        const mul=1+.056*speed+warp*1.86
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x*mul,y*mul)
        ctx.strokeStyle='rgba(143,210,255,'+(.16+m*.53)+')';ctx.stroke()
      }
    }
    if(wp)glow(ctx,0,0,h*.66,'#74caff'+Math.round(warp*240).toString(16).padStart(2,'0'))
    else for(const a of [...f.obstacles].sort((a,b)=>b.at-a.at)){
      const depth=lens.z-zAt(a,time)
      if(depth<.035)continue
      const k=focal/depth,x=k*(a.x-lens.x),y=k*(lens.y-a.y)
      const size=k*a.r*clamp((time-a.born)/6,0,1)
      if(size<.5 || Math.abs(x)>w*.6+size*1.2 || Math.abs(y)>h*.68+size*1.2)continue
      drawSolid(ctx,salvage[a.kind]||rocks[a.key%4],x,y,size,a,time,clock)
      if(impact<0 && a.at-time<50 && a.at-time>1 && contact(a,f.x,f.y)){
        const c=Math.cos(roll),s=Math.sin(roll)
        warningFor(warn,cx+x*c-y*s,horizon+x*s+y*c,size*2)
      }
    }
    ctx.restore()
    if(impact>=0)glow(ctx,px,py,(pilot?h:scale)*(.47+impact),'#ff8025'+Math.round(255*Math.max(0,1-impact)).toString(16).padStart(2,'0'))
    else if(!pilot&&craft.naturalWidth){
      ctx.save();ctx.translate(px,py);ctx.rotate(f.vx*7.5)
      const width=scale*(.415-.11*warp)
      ctx.drawImage(craft,-width*.5,-width*.31,width,width*.615)
      ctx.restore()
    }
    return lens
  }}
}
