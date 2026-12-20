import {clamp,height,moves,distance} from './battle.js'
const INK='#0c0d0f',GOLD='#ffcd11',TAU=Math.PI*2
const sin=Math.sin,cos=Math.cos
const labelFont='system-ui,"Hiragino Kaku Gothic ProN",Meiryo,sans-serif'
export function renderer(canvas){
  const c=canvas.getContext('2d',{alpha:false})
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
  let w=0,h=0,z=1,dpr,centerX=0,centerY=0,targets=[],shake=0,shakeAt=0
  let last=0,camera=null
  function disk(x,y,r,color){
    c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,TAU);c.fill()
  }
  function stroke(color,width,...xy){
    c.strokeStyle=color;c.lineWidth=width
    c.beginPath();c.moveTo(xy[0],xy[1])
    for(let i=2;i<xy.length;i+=2)c.lineTo(xy[i],xy[i+1])
    c.stroke()
  }
  function poly(fill,...xy){
    c.fillStyle=fill;c.beginPath();c.moveTo(xy[0],xy[1])
    for(let i=2;i<xy.length;i+=2)c.lineTo(xy[i],xy[i+1])
    c.closePath();c.fill()
  }
  function text(s,x,y,size,color=INK,border=4,max=150){
    c.font='800 '+size+'px '+labelFont;c.textAlign='center';c.textBaseline='middle'
    if(border){c.lineWidth=border;c.strokeStyle='#fff';c.strokeText(s,x,y,max)}
    c.fillStyle=color;c.fillText(s,x,y,max)
  }
  function grid(){
    c.fillStyle='#fff';c.fillRect(0,0,w,h)
    const step=32*z
    const lines=(mid,end,len,vert)=>{
      for(let i=Math.ceil(-mid/step);i<=(end-mid)/step;i++){
        const q=Math.round((mid+i*step)*dpr)/dpr
        const size=i===0?1.8:i%5===0?1.2:.82
        c.fillStyle=i===0?'#858b94':i%5===0?'#cdd2d9':'#e6e9ed'
        if(vert)c.fillRect(q-size/2,0,size,len)
        else c.fillRect(0,q-size/2,len,size)
      }
    }
    lines(centerX,w,h,true);lines(centerY,h,w,false)
    const col='#737c89'
    if(centerY>0&&centerY<h){
      for(let i=Math.ceil(-centerX/(5*step));i<=(w-centerX)/(5*step);i++){
        const x=centerX+5*i*step
        stroke(col,1.5,x,centerY-4,x,centerY+4)
        if(i)text(String(i*5),x,centerY+13,10,col,2)
      }
      poly(col,w-3,centerY,w-13,centerY-4,w-13,centerY+4)
      text('X',w-16,centerY-14,12,col,3)
    }
    if(centerX>0&&centerX<w){
      for(let i=Math.ceil(-centerY/(5*step));i<=(h-centerY)/(5*step);i++){
        const y=centerY+5*i*step
        stroke(col,1.5,centerX-4,y,centerX+4,y)
        text(String(i===0?0:-5*i),centerX-14,y+(i===0?14:0),10,col,2)
      }
      poly(col,centerX,3,centerX-4,13,centerX+4,13)
      text('Y',centerX+14,17,12,col,3)
    }
  }
  function sword(x,y,a,power){
    c.save();c.translate(x,y);c.rotate(a)
    stroke(INK,4.5,-10,0,8,0)
    stroke('#fff',1.3,-7,-1,-7,1,-6,1)
    poly(INK,5,-4.3,44,-4.3,54,0,44,4.4,5,4.4)
    poly(power?GOLD:'#fff',8,-2.1,43,-2.1,49,0,43,1.45,8,1.45)
    stroke(INK,1,10,.5,41,.25)
    stroke(INK,4.8,6,-8.5,6,8.5)
    stroke(power?'#fff':GOLD,1.6,6,-6,6,6)
    disk(0,0,4.1,INK)
    c.restore()
  }
  function arc(x,y,r,a,b,thick,color){
    c.fillStyle=color;c.beginPath()
    const n=32
    for(let i=0;i<=n;i++){
      const k=i/n,t=a+(b-a)*k
      c.lineTo(x+r*cos(t),y+r*sin(t))
    }
    for(let i=n;i>=0;i--){
      const k=i/n,t=a+(b-a)*k,r2=r-thick*Math.pow(sin(k*Math.PI),.75)
      c.lineTo(x+r2*cos(t),y+r2*sin(t))
    }
    c.fill()
  }
  function special(p,t){
    if(p.swing?.kind!=='ultimate')return
    const u=clamp((t-p.swing.t)/moves.ultimate.duration)
    if(u>=1)return
    const r=206*(1-(1-u)**5)
    c.save();c.translate(p.x,-p.y-30-height(p,t))
    c.globalAlpha=1-u*u
    disk(0,0,r,'#ffce1829')
    for(let i=0;i<5;i++){
      const a=u*9+i*TAU/5
      arc(0,0,r,a,a+1.19,14,INK)
      arc(0,0,r-3>=0?r-3:0,a,a+1.1,8,GOLD)
      arc(0,0,r*.78,-a,-a+1.36,16,GOLD)
    }
    for(let i=0;i<19;i++){
      c.rotate(1.6535)
      poly(i%3?GOLD:INK,r*.34,-3,r*(.78+.24*sin(i)),0,r*.37,2)
    }
    c.restore()
  }
  function dummy(p){
    stroke(INK,5,-15,0,15,0)
    stroke(INK,7,0,0,0,-35)
    disk(0,-40,23,INK);disk(0,-40,20,'white')
    disk(0,-40,15,INK);disk(0,-40,11,'white')
    disk(0,-40,6,GOLD)
    if(!p.hp)text('K.O.',0,-40,17)
  }
  function fighter(p,t,self){
    const lift=height(p,t),running=Boolean(p.mx||p.my)
    const phase=t*.017+(p.id.charCodeAt(0)%5),step=sin(phase)
    const swing=p.swing,kind=swing?.kind,part=swing?clamp((t-swing.t)/moves[kind].duration):1
    const striking=part<1,skill=striking&&kind==='skill',finisher=striking&&kind==='ultimate'
    const hit=p.hit?1-clamp((t-p.hit)/235):0
    c.save();c.translate(p.x,-p.y)
    c.fillStyle='#10111525';c.beginPath();c.ellipse(0,0,26-lift*.13,4.3-lift*.022,0,0,TAU);c.fill()
    if(p.id==='dummy'){
      c.save();c.rotate(hit*.15);dummy(p);c.restore();c.restore();return
    }
    c.translate(0,-lift)
    const face=striking&&Math.abs(swing.ax)>.15?Math.sign(swing.ax):p.face
    c.scale(face,1)
    if(!p.hp){c.rotate(-Math.min(Math.PI/2,(t-p.hit)/160));c.globalAlpha=.42}
    if(p.safe>t){disk(0,-37,45,'#ffd82630');arc(0,-37,44,t*.005,t*.005+5,2,'#e4b312')}
    const bob=reduced?0:running?3*Math.abs(cos(phase)):1.55*sin(t*.004)
    const lean=skill?17:running?9:5
    const force=striking?Math.sin(part*Math.PI):0
    const hips= -29+bob+force*3,neck=hips-24+(running?3:0)+force*2
    const nx=lean+force*7-hit*12
    const color=hit>.66?'#bd3216':INK
    if(skill){
      c.save();c.globalAlpha=.85*(1-part)
      for(let i=0;i<7;i++)poly(i%2?INK:GOLD,6,-12-i*6,-64-(i%3)*31,-12-i*6,-15,-10-i*6)
      c.restore()
    }
    if(lift>2){
      stroke(color,6.8,0,hips,-10,-14,-24,-18)
      stroke(color,6.8,0,hips,19,hips+1,16,-7,21,-6)
    }else if(running&&!skill){
      for(const sign of [-1,1]){
        const end=step*sign*21,knee=sign*step*10+8,raise=Math.max(0,cos(phase)*sign)*16
        stroke(color,6.6,0,hips,knee,-14-raise*.5,end,-2-raise,end+5,-2-raise)
      }
    }else{
      stroke(color,6.8,0,hips,-9,hips*.49,-19-force*6,-2,-13-force*6,-2)
      stroke(color,6.8,0,hips,16+force*5,hips*.6,18+force*4,-2,24+force*4,-2)
    }
    stroke(color,8.8,0,hips,nx,neck)
    stroke(color,5.8,nx,neck+3,nx-16,neck+(running?7:6),nx-22,neck+(striking?6:17))
    if(self){
      const wave=reduced?0:sin(t*.014)*3
      c.fillStyle=GOLD;c.strokeStyle=INK;c.lineWidth=1.4
      c.beginPath();c.moveTo(nx,neck)
      c.quadraticCurveTo(-8,neck-9,-17,neck-5)
      c.lineTo(-30,neck-5+wave);c.lineTo(-24,neck+wave);c.lineTo(-32,neck+3+wave)
      c.quadraticCurveTo(-17,neck-1,nx,neck+4);c.closePath();c.fill();c.stroke()
    }
    disk(nx+2,neck-13.5,12,color)
    poly('white',nx+2,neck-11,nx+12,neck-15,nx+10,neck-12,nx+3,neck-9)
    if(self)stroke(GOLD,3.1,nx-4,neck,nx+4,neck+1)
    // The hand, blade and painted trail share one animated angle.
    let a=-.93+(running?.27:.028*step),hx=nx+17,hy=neck+12
    if(striking){
      const forward=Math.atan2(-swing.ay,Math.abs(swing.ax))
      const direction=swing.combo===1?-1:1
      const amount=clamp(part*1.88)
      const cut=1-(1-amount)**3
      const finish=clamp((part-.55)/.45)
      const sweep=finisher?TAU*1.36:skill?1.6:2.55
      a=(forward+direction*(cut-.5)*sweep)*(1-finish)+a*finish
      hx=nx+9+14*cos(a);hy=neck+9+14*sin(a)
      if(part<.76){
        c.save();c.globalAlpha=clamp(1-part*1.3)
        const r=skill?102:finisher?93:73
        const from=a-direction*(skill?1.7:2.25)
        arc(nx+7,neck+9,r,from,a,skill?17:12,INK)
        arc(nx+7,neck+9,r-2,from+.1*direction,a,skill?11:7,skill||finisher?GOLD:'white')
        arc(nx+7,neck+9,r+6,from+.45*direction,a,2.3,INK)
        c.restore()
      }
    }
    stroke(color,6.3,nx,neck+4,(nx+hx)*.5-1,hy+5,hx,hy)
    sword(hx,hy,a,skill||finisher)
    c.restore()
  }
  function label(p,t,self,stack){
    if(!p.hp)return
    const dummy=p.id==='dummy',air=height(p,t)
    const s=Math.max(.88,z),font=13*s
    const x=clamp(centerX+p.x*z,38,w-38)
    let y=centerY-(p.y+air+(dummy?80:95))*z
    if(x<0||y<0||y>h)return
    for(const point of stack)if(Math.abs(x-point.x)<76*s&&Math.abs(y-point.y)<29*s)y=point.y-29*s
    stack.push({x,y})
    if(self){
      poly(INK,x-6*s,y+10*s,x+6*s,y+10*s,x,y+17*s)
      poly(GOLD,x-3.8*s,y+11*s,x+3.8*s,y+11*s,x,y+15*s)
    }else{
      c.fillStyle=INK;c.fillRect(x-22*s,y+9*s,44*s,5*s)
      c.fillStyle='#fff';c.fillRect(x-21*s,y+10*s,42*s,3*s)
      c.fillStyle=dummy?GOLD:'#43cd79';c.fillRect(x-21*s,y+10*s,42*s*p.hp/100,3*s)
    }
    text(p.name,x,y,font,INK,4*s,122*s)
  }
  function particles(t){
    targets=targets.filter(h=>t-h.time<580)
    for(const hit of targets){
      const k=clamp((t-hit.time)/580)
      c.save();c.translate(hit.x,-hit.y-38-hit.z)
      c.globalAlpha=1-k*k
      if(k<.44){
        const r=17+92*k
        c.save()
        for(let i=0;i<9;i++){
          c.rotate(.698)
          poly(i%2?GOLD:INK,7,-2,r*(i%2?1:1.3),0,8,3)
        }
        disk(0,0,7,'#fff');c.restore()
      }
      text('−'+hit.amount,7,-16-42*k,18,INK)
      if(hit.ko)text('K.O.',0,-62-42*k,25,'#d03a12')
      c.restore()
    }
  }
  function direction(me,p){
    const x=centerX+p.x*z,y=centerY-(p.y+40)*z
    if(x>12&&x<w-12&&y>25&&y<h-18)return
    const dx=x-w*.5,dy=y-h*.5
    const k=Math.min((w*.5-32)/Math.abs(dx),(h*.5-76)/Math.abs(dy))
    const px=w*.5+k*dx,py=h*.5+k*dy
    c.save();c.translate(px,py);c.rotate(Math.atan2(dy,dx))
    poly(INK,12,0,-7,8,-2,0,-7,-8)
    c.restore();text(String(Math.ceil(distance(p,me)/32)),px,py+16,11)
  }
  return {
    reset(){camera=null;targets=[];last=0},
    damage(msg,time){
      targets.push(...msg.hits.map(h=>({...h,time})))
      shake=msg.action==='ultimate'?9:msg.action==='skill'?5:3;shakeAt=time
    },
    draw(list,t){
      const me=list[0]
      if(!me)return
      if(w!==innerWidth||h!==innerHeight){
        w=innerWidth;h=innerHeight;dpr=Math.min(devicePixelRatio,2.25)
        canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
        z=clamp(Math.min(w/376,h/450),.76,1.36)
        c.setTransform(dpr,0,0,dpr,0,0)
        c.lineJoin='round';c.lineCap='round'
      }
      const dt=Math.max(0,t-last);last=t
      if(!camera||distance(camera,me)>250)camera={x:me.x,y:me.y}
      const k=1-Math.exp(-dt*.022)
      camera.x+=(me.x-camera.x)*k;camera.y+=(me.y-camera.y)*k
      const bounce=reduced?0:shake*(1-clamp((t-shakeAt)/180))
      centerX=w*.5-camera.x*z+bounce*sin(t*.1)
      centerY=h*(w<h?.444:.56)+camera.y*z+bounce*cos(t*.13)
      grid()
      const visible=list.filter(p=>Math.abs(centerX+p.x*z-w*.5)<w*.5+240*z&&Math.abs(centerY-p.y*z-h*.5)<h*.5+260*z)
      c.save();c.translate(centerX,centerY);c.scale(z,z)
      for(const p of visible)special(p,t)
      for(const p of visible.sort((a,b)=>b.y-a.y))fighter(p,t,p===me)
      particles(t);c.restore()
      const stack=[]
      for(const p of [...visible].sort((a,b)=>a.y-b.y)){
        if(centerX+p.x*z<0||centerX+p.x*z>w)continue
        label(p,t,p===me,stack)
      }
      if(list.length>1){
        const nearest=list.slice(1).filter(p=>p.hp).sort((a,b)=>distance(me,a)-distance(me,b))[0]
        if(nearest)direction(me,nearest)
      }
    }
  }
}
