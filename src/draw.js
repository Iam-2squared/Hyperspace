import {BLOCK,EDGE,LIMIT,onMap,tileKey,touches} from './terrain.js'
import {clamp,CELL,moveFor,ultimate,shotX,FULL,chargeLevel,weapons} from './battle.js'
import {edgeNames} from './overview.js'
const INK='#0c0d0f',GOLD='#ffcd11',TAU=Math.PI*2
const sin=Math.sin,cos=Math.cos
const labelFont='system-ui,"Hiragino Kaku Gothic ProN",Meiryo,sans-serif'
export function renderer(canvas){
  const c=canvas.getContext('2d',{alpha:false})
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
  let w=0,h=0,zoom=1,dpr,centerX=0,centerY=0,targets=[],shake=0,shakeAt=0
  let last=0,camera=null,lead=0,scale=1,rise=0,preview=null,fragments=[],header=84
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
    const step=CELL*zoom,axis='#76808a'
    const start=Math.ceil(-centerX/step),end=Math.floor((w-centerX)/step)
    // The horizontal axis doubles as the floor. The strip below it belongs
    // to the controls, not the arena. No negative Y cells or tick labels.
    for(let i=start;i<=end;i++){
      const x=Math.round((centerX+i*step)*dpr)/dpr
      const width=i===0?1.65:i%5===0?1.15:.85
      c.fillStyle=i===0?'#939aa3':i%5===0?'#cdd3d8':'#e5e9ed'
      c.fillRect(x-width/2,0,width,centerY)
      if(i%5===0&&Math.abs(i)<LIMIT){
        stroke(INK,1.5,x,centerY-5,x,centerY)
        if(x>9&&x<w-28)text(String(i),x,centerY+23,11,axis,2)
      }
    }
    for(let i=Math.max(1,Math.ceil((centerY-h)/step));i*step<=centerY;i++){
      const y=Math.round((centerY-i*step)*dpr)/dpr
      c.fillStyle=i%5===0?'#cdd3d8':'#e5e9ed'
      c.fillRect(0,y-.5,w,i%5===0?1.2:.85)
      if(i%5===0&&y>27&&centerX>0&&centerX<w){
        stroke(axis,1.35,centerX-4,y,centerX+4,y)
        text(String(i),centerX-14,y,10,axis,3)
      }
    }
    if(centerX>0&&centerX<w){
      poly(axis,centerX,4,centerX-4,14,centerX+4,14)
      text('Y',centerX+13,17,12,axis,3)
    }
    c.fillStyle='#eef0f2';c.fillRect(0,centerY,w,10)
    for(let x=(centerX%12)-12;x<w+12;x+=12)stroke('#bcc2c8',1.1,x,centerY+10,x+9,centerY+1)
    c.fillStyle=INK;c.fillRect(0,centerY,w,3)
    poly(INK,w-2,centerY+1,w-14,centerY-4,w-14,centerY+6)
    text('X',w-16,centerY+22,12,INK,2)
    const left=centerX-EDGE*zoom,right=centerX+EDGE*zoom,top=centerY-EDGE*zoom
    for(const side of [-1,1]){
      const x=side<0?left:right
      if(x<0||x>w)continue
      c.fillStyle='#f3f4f5';c.fillRect(x,0,side<0?-x:w-x,h)
      stroke(INK,3,x,0,x,centerY+2)
      for(let y=centerY%22-22;y<Math.min(h,centerY)-9;y+=22)
        stroke(GOLD,5,x+side*5,y+9,x+side*10,y)
      text(side<0?'−300':'+300',x+side*35,Math.min(h*.38,centerY-45),13)
      text(String(side*LIMIT),x,centerY+23,11,axis,2)
    }
    if(top>0){
      c.fillStyle='#f3f4f5';c.fillRect(0,0,w,top)
      stroke(INK,2,Math.max(left,0),top,Math.min(right,w),top)
      text('Y 300',w*.75,top-13,11)
    }
  }
  function point(x,y){
    if(!w||x<0||x>=w||y<0||y>=Math.min(centerY,h))return null
    const i=Math.floor((x-centerX)/(zoom*BLOCK)),j=Math.floor((centerY-y)/(zoom*BLOCK))
    return onMap(i,j)?{i,j}:null
  }
  function paintBlock(b){
    const x=b.i*BLOCK,y=-(b.j+1)*BLOCK
    c.fillStyle=b.hp===1?'#fff1dd':'#e8edf1'
    c.fillRect(x,y,BLOCK,BLOCK)
    c.fillStyle=b.hp===1?'#ff905b':GOLD
    c.fillRect(x,y,BLOCK,7)
    stroke('#a9b3bb',1.3,x+CELL,y+8,x+CELL,y+BLOCK)
    stroke('#a9b3bb',1.3,x,y+CELL,x+BLOCK,y+CELL)
    stroke(INK,1.8,x,y+7,x+BLOCK,y+7)
    for(const dx of [8,56])for(const dy of [15,56])disk(x+dx,y+dy,2.3,'#556069')
    c.strokeStyle=INK;c.lineWidth=2.8;c.strokeRect(x,y,BLOCK,BLOCK)
    if(b.hp===1){
      stroke(INK,3.2,x+38,y,x+24,y+24,x+39,y+30,x+21,y+53,x+25,y+64)
      stroke(INK,2.4,x+31,y+39,x+47,y+44,x+53,y+38,x+64,y+51)
    }
    if(b.mine){
      disk(x+32,y+32,10,INK);disk(x+32,y+32,8,GOLD)
      stroke(INK,2.8,x+28,y+32,x+36,y+32)
    }
  }
  function structures(tiles,list,t){
    if(tiles?.size){
      const i0=Math.floor(-centerX/zoom/BLOCK),i1=Math.floor((w-centerX)/zoom/BLOCK)
      const j0=Math.max(0,Math.floor((centerY-h)/zoom/BLOCK)),j1=Math.floor(centerY/zoom/BLOCK)
      if(tiles.size<(i1-i0+1)*(j1-j0+1)){
        for(const b of tiles.values())if(b.i>=i0&&b.i<=i1&&b.j>=j0&&b.j<=j1)paintBlock(b)
      }else{
        for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++){
          const b=tiles.get(tileKey(i,j))
          if(b)paintBlock(b)
        }
      }
    }
    if(preview){
      const b=point(preview.x,preview.y)
      if(b){
        const x=b.i*BLOCK,y=-(b.j+1)*BLOCK
        const occupied=tiles.has(tileKey(b.i,b.j))
        const denied=!occupied&&list.some(p=>p.hp&&touches(b,p))
        const blocked=denied||(occupied&&!preview.painting)
        c.save();c.fillStyle=blocked?'#ff653235':'#ffcb1345'
        c.fillRect(x,y,BLOCK,BLOCK)
        c.strokeStyle=blocked?'#c9461b':'#b88500'
        c.lineWidth=2.4;c.setLineDash([7,4]);c.strokeRect(x+1,y+1,BLOCK-2,BLOCK-2)
        c.restore()
        if(!occupied){
          stroke(denied?'#c9461b':INK,3,x+22,y+32,x+42,y+32)
          if(!denied)stroke(INK,3,x+32,y+22,x+32,y+42)
        }
      }
    }
    if(!fragments.length)return
    fragments=fragments.filter(b=>t-b.time<310)
    for(const b of fragments){
      const u=clamp((t-b.time)/310)
      const x=(b.i+.5)*BLOCK,y=-(b.j+.5)*BLOCK
      c.save()
      c.globalAlpha=1-u
      if(b.hp===2){
        c.strokeStyle=GOLD;c.lineWidth=3
        c.strokeRect(x-32-u*8,y-32-u*8,64+16*u,64+16*u)
      }else for(let k=0;k<(b.hp?5:12);k++){
        const a=k*2.4,r=9+u*(32+(k%4)*11),size=(k%3+2)*(2-u)
        c.fillStyle=k%3===1?GOLD:INK
        c.fillRect(x+cos(a)*r,y+sin(a)*r+u*u*43,size,size)
      }
      c.restore()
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
  function dagger(x,y,a,power){
    c.save();c.translate(x,y);c.rotate(a)
    stroke(INK,5,-10,0,6,0)
    poly(INK,2,-4,22,-4,39,-10,32,0,23,4,2,4)
    poly(power?GOLD:'#fff',6,-1.6,22,-1.6,33,-6,26,.5,22,1.4,6,1.4)
    stroke(INK,4,4,-7,4,7);stroke(GOLD,1.7,4,-5,4,5)
    c.restore()
  }
  function spear(x,y,a,power){
    c.save();c.translate(x,y);c.rotate(a)
    stroke(INK,5,-53,0,78,0)
    stroke('#fff',1,-48,-1,57,-1)
    stroke(INK,8,-52,0,-48,0)
    poly(INK,59,0,78,-8.5,106,0,78,8.5)
    poly(power?GOLD:'#fff',66,0,78,-5.2,97,0,78,5.2)
    stroke(INK,1.6,66,0,98,0)
    poly(INK,63,0,53,11,30,13,44,5,36,2)
    poly(GOLD,60,1,52,9,37,11,48,5,42,3)
    stroke(INK,7,58,0,63,0);stroke(GOLD,3,60,0,61,0)
    c.restore()
  }
  function heavy(x,y,a,hammer,power){
    c.save();c.translate(x,y);c.rotate(a)
    stroke(INK,6,-15,0,52,0);stroke(GOLD,2,3,0,43,0)
    stroke(INK,8,-14,0,-12,0)
    if(hammer){
      poly(INK,35,-17,41,-23,57,-23,63,-17,63,17,57,23,41,23,35,17)
      poly(power?GOLD:'#fff',39,-16,43,-19,55,-19,59,-16,59,16,55,19,43,19,39,16)
      stroke(INK,4,38,-11,60,-11);stroke(INK,4,38,11,60,11)
      poly(INK,49,-7,55,0,49,7,43,0);disk(49,0,2,GOLD)
    }else{
      for(const side of [-1,1]){
        c.save();c.scale(1,side)
        poly(INK,42,-2,37,-13,29,-22,48,-28,70,-24,59,-14,55,-2)
        poly(power?GOLD:'#fff',46,-4,42,-15,37,-21,48,-24,62,-22,55,-15,52,-4)
        stroke(INK,2,40,-18,49,-20,59,-19);c.restore()
      }
      disk(49,0,8,INK);disk(49,0,4,GOLD)
    }
    c.restore()
  }
  function star(x,y,angle,r,power){
    c.save();c.translate(x,y);c.rotate(angle);c.scale(r/20,r/20)
    for(let i=0;i<4;i++){
      c.rotate(TAU/4)
      poly(INK,-7,1,-6,-8,3,-21,4,-10,10,-3,3,4)
      poly(power?GOLD:'#fff',-4,-6,-3,-8,1,-15,0,-9,3,-7)
    }
    disk(0,0,5,power?GOLD:'#fff');disk(0,0,2.5,INK)
    c.restore()
  }
  function staff(x,y,a,power,t){
    c.save();c.translate(x,y);c.rotate(a)
    stroke(INK,6,-46,0,34,0);stroke(GOLD,2,-40,0,27,0);disk(-46,0,4,INK)
    for(const s of [-1,1]){
      poly(INK,25,0,36,13*s,54,15*s,42,8*s,37,0)
      stroke(GOLD,2,31,0,38,9*s,45,11*s)
    }
    disk(46,0,10,INK);disk(46,0,7,power?'#ff7623':GOLD)
    disk(46,0,3+sin(t*.012),'#fff');c.restore()
  }
  function arrow(x,y,power){
    stroke(INK,power?5:3,x-55,y,x+3,y)
    poly(INK,x-9,y-7,x+13,y,x-9,y+7,x-5,y)
    poly(INK,x-42,y,x-51,y-6,x-61,y-6,x-55,y,x-61,y+6,x-51,y+6)
    if(power){
      stroke(GOLD,2,x-52,y,x+3,y)
      poly(GOLD,x-6,y-4,x+6,y,x-6,y+4,x-3,y)
    }
  }
  function bow(x,y,draw,power){
    c.save();c.translate(x,y)
    stroke(INK,2,-6,-33,-7-draw*20,0,-6,33)
    const limb=()=>{
      c.beginPath();c.moveTo(-8,-34)
      c.bezierCurveTo(-8,-24,11,-27,9,0)
      c.bezierCurveTo(11,27,-8,24,-8,34)
    }
    c.strokeStyle=INK;c.lineWidth=5.2;limb();c.stroke()
    c.strokeStyle=GOLD;c.lineWidth=1.5;limb();c.stroke()
    stroke(INK,7,9,-5,9,5)
    if(draw>.52)arrow(48-draw*20,0,power)
    c.restore()
  }
  function projectile(s,t){
    if(t<s.t||t>=s.end)return
    const delta=s.correction
    const x=shotX(s,t)+(delta?delta.x*(1-clamp((t-delta.t)/140)):0)
    if(Math.abs(centerX+x*zoom-w*.5)>w*.5+200*zoom)return
    const d=Math.abs(x-s.x),power=s.kind!=='attack'
    c.save();c.translate(x,-s.y-39);c.scale(s.face,1)
    c.globalAlpha=clamp((s.end-t)/48)
    const trail=Math.min(d,power?174:96)
    if(s.kind==='rush'){
      const line=[24,-9,-trail*.4,13,-trail*.27,-4,-trail*.79,9,-trail*.65,-7,-d,6]
      stroke(INK,13,...line);stroke(GOLD,8,...line);stroke('white',2.5,...line)
      arc(-36,0,68,-1.33,1.22,17,INK)
      arc(-36,0,65,-1.28,1.17,11,GOLD)
      arc(-38,0,62,-1.2,1.12,4,'white')
      c.restore()
      return
    }
    if(s.kind==='power'||s.kind==='full'){
      const full=s.kind==='full',scale=full?1.42:1.18
      for(const dir of [-1,1]){
        poly(full?'#ff8026':'#ffb72f',6,dir*11,-trail*.32,dir*34,-d,dir*9,-trail*.43,dir*20)
        poly(GOLD,10,dir*9,-trail*.4,dir*26,-trail,dir*13)
      }
      if(full)arc(-15,0,56,-1.87,1.87,7,'#ff8e1d')
      c.scale(scale,scale)
    }
    if(power){
      // Flat ink contours and a broken gold ribbon make the direction legible.
      poly('#ffd02466',14,0,-trail*.63,-12,-trail*.32,-4,-trail,0,-trail*.24,7,-trail*.64,12)
      poly(GOLD,12,0,-trail*.95,-4,-trail*.6,0,-trail*.77,4)
      for(let i=0;i<6;i++){
        const v=(d*.009+i*.217)%1,dy=(i%2?1:-1)*(6+v*18)
        const bx=-v*trail
        poly(i%3?GOLD:INK,bx,dy,bx-.31*trail,dy+(i%2?2:-2),bx,dy+2)
      }
    }else stroke('#20202074',1.3,-trail,0,0,0)
    if(s.weapon==='sword'){
      arc(-13,0,38,-1.45,1.45,8,INK)
      arc(-13,0,35,-1.35,1.35,5,GOLD)
      c.save();c.translate(-43,0);c.scale(1.22,1.35);sword(0,0,0,true);c.restore()
    }else if(s.weapon==='dual'){
      const a=(t-s.t)*.029
      for(let i=0;i<2;i++){
        const b=a+i*Math.PI
        arc(0,0,36,b,b+2.6,7,INK);arc(0,0,34,b,b+2.4,4,GOLD)
        dagger(0,0,b,true)
      }
      disk(0,0,5,INK);disk(0,0,2.8,GOLD)
    }else if(s.weapon==='spear'){
      const dy=sin(d*.055)*8
      stroke(INK,5,13,0,-26,-14,-47,dy,-60,-6,-109,dy*1.4)
      stroke(GOLD,2,13,0,-26,-14,-47,dy,-60,-6,-109,dy*1.4)
      spear(-85,0,0,true)
    }else if(s.weapon==='axe'){
      const spin=(t-s.t)*.026
      arc(0,0,37,spin,spin+4,7,INK);arc(0,0,34,spin,spin+4,4,GOLD)
      c.rotate(spin);heavy(-25,0,0,false,true)
    }else if(s.weapon==='hammer'){
      for(let i=0;i<3;i++){
        const r=1-i*.22
        c.save();c.translate(-i*35,34);c.scale(r,r)
        const tip=55+sin(t*.03+i)*11
        poly(INK,-23,0,-35,-32,-15,-24,7,-tip,13,-30,30,-41,16,0)
        poly(GOLD,-15,-4,-27,-24,-12,-17,5,-tip+12,10,-22,22,-30,12,-4)
        stroke(INK,4,-39,1,29,1);c.restore()
      }
    }else if(s.weapon==='star'){
      star(0,0,(t-s.t)*.031,power?30:14,power)
    }else if(s.weapon==='staff'){
      const r=power?31:15
      c.save();c.scale(r/20,r/20)
      poly(INK,5,-18,-52,-23,-37,-7,-76,1,-51,8,-59,17,4,17)
      poly('#ff7131',0,-14,-43,-18,-27,-4,-56,2,-40,7,-47,13,3,13)
      disk(0,0,20,INK);disk(0,0,17,'#ff7131');disk(2,0,13,GOLD)
      disk(4,0,7+sin(t*.03)*2,'#fff');c.restore()
    }else{
      if(power){
        poly(INK,19,0,-29,-14,-17,0,-29,14)
        poly(GOLD,13,0,-24,-11,-12,0,-24,11)
        stroke(GOLD,2,-23,-8,-86,-8);stroke(GOLD,2,-23,8,-86,8)
      }
      arrow(0,0,power)
    }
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
    const u=clamp((t-p.swing.t)/ultimate.duration)
    if(u>=1)return
    const r=ultimate.reach*(1-(1-u)**5)
    c.save();c.translate(p.x,-p.y-38)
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
    const running=Boolean(p.mx)
    const phase=t*.027+(p.id.charCodeAt(0)%5),step=sin(phase)
    const swing=p.swing,kind=swing?.kind
    const part=swing?clamp((t-swing.t)/moveFor(swing.weapon,kind).duration):1
    const striking=part<1,skill=striking&&kind!=='attack'&&kind!=='ultimate',finisher=striking&&kind==='ultimate'
    const hit=p.hit?1-clamp((t-p.hit)/235):0
    c.save();c.translate(p.x,-p.y)
    if(p.id==='dummy'){
      c.save();c.rotate(hit*.15);dummy(p);c.restore();c.restore();return
    }
    if(!reduced&&p.jumps===2&&p.leap!=null&&t-p.leap<210){
      const u=clamp((t-p.leap)/210)
      c.save();c.translate(p.liftX-p.x,p.y-p.liftY)
      c.globalAlpha=1-u;c.scale(1,.28)
      c.beginPath();c.arc(0,0,14+u*51,0,TAU)
      c.lineWidth=6;c.strokeStyle=INK;c.stroke()
      c.lineWidth=3;c.strokeStyle=GOLD;c.stroke();c.restore()
    }
    const face=striking?swing.face:p.face
    const weapon=(striking?swing.weapon:p.weapon)||'sword'
    if(p.focus){
      const fill=clamp((t-p.focus.t)/FULL),level=chargeLevel(p,t)
      const angle=reduced?0:(t-p.focus.t)*.007,r=54-fill*10
      disk(0,-37,r,level===2?'#ffaf153c':'#ffcf1620')
      for(let i=0;i<3;i++){
        const a=angle+i*TAU/3
        arc(0,-37,r+3,a,a+1.7,4+level,level===2?'#fa7410':GOLD)
        if(!reduced)for(let j=0;j<4;j++){
          const u=(t*.002+j/4)%1,rad=r+24*(1-u),theta=a+u*1.65
          const x=rad*cos(theta),y=-37+rad*sin(theta),k=1.8+fill*3
          poly(j%2?GOLD:INK,x-k,y,x,y-k*1.6,x+k,y,x,y+k*1.6)
        }
      }
    }
    if(p.dive&&!reduced)for(const x of [-31,-22,22,31]){
      poly(Math.abs(x)>25?INK:GOLD,x,-21,x-2,-55,x,-119-Math.abs(x)*sin(t*.04),x+2,-56)
    }
    const burst=p.force?.burst
    if(burst&&!reduced){
      const u=clamp((t-p.force.t)/p.force.ms)
      c.save();c.scale(Math.sign(p.force.x),1);c.globalAlpha=1-u*u
      if(p.force.rush){
        for(const y of [-19,-48]){
          const path=[8,y,-40,y-11,-31,y,-113,y-8,-98,y+3,-185,y-1]
          stroke(INK,7,...path);stroke(GOLD,4,...path)
        }
      }
      for(let i=0;i<7;i++){
        const y=-8-8*i
        poly(i%2?INK:GOLD,10,y,-27-(i%4+1)*u*32,y-2,-12,y+3)
      }
      c.restore()
    }
    c.scale(face,1)
    if(!p.hp){c.rotate(-Math.min(Math.PI/2,(t-p.hit)/160));c.globalAlpha=.42}
    if(p.safe>t){disk(0,-37,45,'#ffd82630');arc(0,-37,44,t*.005,t*.005+5,2,'#e4b312')}
    const bob=reduced?0:running?3*Math.abs(cos(phase)):1.55*sin(t*.004)
    const lean=burst?22:skill?15:running?14:5
    const force=striking?Math.sin(part*Math.PI):0
    const hips= -29+bob+force*3,neck=hips-24+(running?3:0)+force*2
    const nx=lean+force*7-hit*12
    const color=hit>.66?'#bd3216':INK
    if(skill){
      c.save();c.globalAlpha=.85*(1-part)
      for(let i=0;i<7;i++)poly(i%2?INK:GOLD,6,-12-i*6,-64-(i%3)*31,-12-i*6,-15,-10-i*6)
      c.restore()
    }
    if(burst||!p.grounded){
      const tuck=burst?1:clamp(.58+p.vy*.35,.15,1)
      stroke(color,6.8,0,hips,-10,-14,-19-5*tuck,-4-14*tuck)
      stroke(color,6.8,0,hips,19,hips+11-tuck*10,16,-3-tuck*7,21,-2-tuck*7)
    }else if(running&&!skill){
      for(const sign of [-1,1]){
        const end=step*sign*25,knee=sign*step*14+7,raise=Math.max(0,cos(phase)*sign)*20
        stroke(color,6.6,0,hips,knee,-14-raise*.5,end,-2-raise,end+5,-2-raise)
      }
    }else{
      stroke(color,6.8,0,hips,-9,hips*.49,-19-force*6,-2,-13-force*6,-2)
      stroke(color,6.8,0,hips,16+force*5,hips*.6,18+force*4,-2,24+force*4,-2)
    }
    stroke(color,8.8,0,hips,nx,neck)
    if(weapon==='dual'){
      const back=sin(Math.PI*part)
      const bx=nx-23+back*27,by=neck+17-back*10
      stroke(color,5.8,nx,neck+3,nx-17,neck+6,bx,by)
      dagger(bx,by,2.83+back*2.5,skill||finisher)
    }else if(weapon!=='bow'&&weapon!=='spear'&&weapon!=='hammer'&&weapon!=='axe'){
      stroke(color,5.8,nx,neck+3,nx-16,neck+(running?7:6),nx-22,neck+(striking?6:17))
    }
    if(self){
      const wave=reduced?0:sin(t*.014)*3
      c.fillStyle=GOLD;c.strokeStyle=INK;c.lineWidth=1.4
      c.beginPath();c.moveTo(nx,neck)
      c.quadraticCurveTo(-8,neck-9,-17,neck-5)
      const reach=burst?70:running?47:32
      c.lineTo(2-reach,neck-5+wave);c.lineTo(8-reach,neck+wave);c.lineTo(-reach,neck+3+wave)
      c.quadraticCurveTo(-17,neck-1,nx,neck+4);c.closePath();c.fill();c.stroke()
    }
    disk(nx+2,neck-13.5,12,color)
    poly('white',nx+2,neck-11,nx+12,neck-15,nx+10,neck-12,nx+3,neck-9)
    if(self)stroke(GOLD,3.1,nx-4,neck,nx+4,neck+1)
    const power=skill||finisher
    if(weapon==='bow'){
      const draw=striking?clamp((part-.12)/.88):1
      const x=nx+21+(1-draw)*5,y=neck+10
      stroke(color,6,nx,neck+4,nx-14,y-6,x-7-20*draw,y)
      stroke(color,6.2,nx,neck+4,nx+12,y+3,x+8,y)
      bow(x,y,draw,power)
    }else if(weapon==='staff'||weapon==='star'){
      const push=striking?Math.sin(Math.PI*Math.sqrt(part)):0
      const hx=nx+18+push*15,hy=neck+16-push*8
      stroke(color,6.3,nx,neck+4,nx+6+push*11,hy+7,hx,hy)
      if(weapon==='staff')staff(hx,hy,-1.34+push*1.27,power,t)
      else if(!striking||part>.58)star(hx+5,hy-2,t*.004,14,power)
      else stroke(INK,3,hx+6,hy-3,hx+28-18*part,hy-7)
    }else if(weapon==='spear'){
      const thrust=striking?sin(Math.PI*Math.sqrt(part)):0
      const angle=finisher?TAU*part:striking?-.37*(1-thrust)**3:running?-.13:-.38
      const x=nx+6+thrust*23,y=neck+14
      stroke(color,6,nx,neck+3,nx-19,y+2,x-21*cos(angle),y-21*sin(angle))
      stroke(color,6,nx,neck+3,nx+11,y+4,x+8*cos(angle),y+8*sin(angle))
      if(thrust>.3){
        poly(GOLD,x+107,y,x+10,y-10*thrust,x+49,y,x+12,y+10*thrust)
        stroke(INK,1.6,x+27,y+9,x+81,y+5)
      }
      spear(x,y,angle,power)
    }else{
      let a=-.93+(running?.27:.028*step),hx=nx+17,hy=neck+12
      if(striking){
        const direction=swing.combo===1?-1:1
        const cut=1-(1-clamp(part*1.88))**3
        const finish=clamp((part-.55)/.45)
        const sweep=finisher?TAU*1.36:skill?1.6:2.55
        a=(direction*(cut-.5)*sweep)*(1-finish)+a*finish
        hx=nx+9+14*cos(a);hy=neck+9+14*sin(a)
        if(part<.85){
          c.save();c.globalAlpha=clamp(1-part*1.16)
          const r=weapon==='dual'?56:finisher?93:weapon==='axe'?94:weapon==='hammer'?86:73
          const from=a-direction*(skill?1.7:2.25)
          arc(nx+7,neck+9,r,from,a,skill?17:12,INK)
          arc(nx+7,neck+9,r-2,from+.1*direction,a,skill?11:7,power?GOLD:'white')
          arc(nx+7,neck+9,r+6,from+.45*direction,a,2.3,INK)
          c.restore()
        }
      }
      stroke(color,6.3,nx,neck+4,(nx+hx)*.5-1,hy+5,hx,hy)
      if(weapon==='dual')dagger(hx,hy,a,power)
      else if(weapon==='axe'||weapon==='hammer'){
        stroke(color,6,nx,neck+5,nx-6,neck+23,hx-9*cos(a),hy-9*sin(a))
        heavy(hx,hy,a,weapon==='hammer',power)
      }else sword(hx,hy,a,power)
    }
    c.restore()
  }
  function label(p,t,self,stack){
    if(!p.hp)return
    const dummy=p.id==='dummy'
    const s=clamp(zoom,.84,1.13),font=13*s
    c.font='800 '+font+'px '+labelFont
    const width=Math.max(self&&p.focus?72*s:0,Math.min(122*s,c.measureText(p.name).width))
    const x=clamp(centerX+p.x*zoom,width/2+5,w-width/2-5)
    let y=centerY-(p.y+(dummy?65:81))*zoom-18*s
    for(const point of stack){
      if(Math.abs(x-point.x)<(width+point.width)*.5+8&&Math.abs(y-point.y)<point.gap)y=point.y-point.gap
    }
    if(y<10)return
    stack.push({x,y,width,gap:(self&&p.focus?53:29)*s})
    if(self){
      if(p.focus){
        const u=clamp((t-p.focus.t)/FULL)
        c.save();c.translate(x,y-16*s);c.scale(s,s)
        if(u===1){
          c.fillStyle=INK;c.beginPath();c.roundRect(-35,-17,70,20,5);c.fill()
          text(weapons[p.weapon].chargedArt,0,-7,11,GOLD,0,65)
        }
        c.fillStyle=INK;c.fillRect(-35,-3,70,7)
        c.fillStyle='white';c.fillRect(-33,-1.5,66,4)
        c.fillStyle=u===1?'#ff9025':GOLD;c.fillRect(-33,-1.5,66*u,4)
        c.fillStyle=INK;c.fillRect(-1,-2,2,5);c.restore()
      }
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
      c.save();c.translate(hit.x,-hit.y-38)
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
      text('−'+hit.amount,7,-16-42*k,Math.max(18,12/zoom),INK)
      if(hit.ko)text('K.O.',0,-62-42*k,25,'#d03a12')
      c.restore()
    }
  }
  function direction({p,x,y,width,angle,edge}){
    const side=edge==='left'?-1:1
    c.save();c.translate(x,y)
    c.fillStyle=p.hp?INK:'#717780'
    c.strokeStyle='white';c.lineWidth=1.8;c.beginPath()
    c.roundRect(-width/2,-11,width,22,11);c.fill();c.stroke()
    text(p.name,-side*8,.5,11,'#fff',0,width-31)
    c.translate(side*(width/2-13),0);c.rotate(angle)
    poly(GOLD,6,0,-5,-5,-3,0,-5,5)
    c.restore()
  }
  return {
    reset(){camera=preview=null;targets=[];fragments=[];last=lead=rise=w=0},
    clearTerrain(){preview=null;fragments=[]},
    point,
    hover(x,y,painting=false){preview=x==null?null:{x,y,painting}},
    terrain(tiles,time){
      let sound
      for(const b of tiles){
        const x=centerX+(b.i+.5)*BLOCK*zoom,y=centerY-(b.j+.5)*BLOCK*zoom
        if(x< -48||x>w+48||y< -48||y>h+48)continue
        sound=b.hp===2?'build':b.hp?'chip':'break'
        if(!reduced)fragments.push({...b,time})
      }
      return sound
    },
    setZoom(value){scale=value;w=0},
    damage(msg,time){
      const shown=msg.hits.filter(h=>Math.abs(centerX+h.x*zoom-w*.5)<w*.5+32)
      if(!shown.length)return false
      targets.push(...shown.map(h=>({...h,time})))
      shake=msg.action==='ultimate'?9:msg.action==='skill'?5:3;shakeAt=time
      return true
    },
    draw(list,t,shots=[],tiles){
      const me=list[0]
      if(!me)return
      if(w!==innerWidth||h!==innerHeight){
        w=innerWidth;h=innerHeight;dpr=Math.min(devicePixelRatio,2,Math.max(1,Math.sqrt(2500000/(w*h))))
        canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
        zoom=clamp(Math.min(w/548,h/620),.54,1.04)*scale
        header=document.getElementById('top').getBoundingClientRect().bottom
        c.setTransform(dpr,0,0,dpr,0,0)
        c.lineJoin='round';c.lineCap='round'
      }
      const dt=Math.max(0,t-last);last=t
      if(camera===null||Math.abs(camera-me.x)>250)camera=me.x
      const k=1-Math.exp(-dt*.034)
      camera+=(me.x-camera)*k
      const bounce=reduced?0:shake*(1-clamp((t-shakeAt)/180))
      const ahead=reduced?0:me.mx*Math.min(w*.09,68*zoom)
      lead+=(ahead-lead)*(1-Math.exp(-dt*.009))
      centerX=w*.5-camera*zoom-lead+bounce*sin(t*.1)
      const inset=w>=h&&h<=510?Math.min(w*.35,204):Math.min(w*.25,112)
      const extent=Math.max(0,EDGE*zoom-w*.5+inset)
      centerX=clamp(centerX,w*.5-extent,w*.5+extent)
      const floor=Math.round(h*(w<h?.55:.605))
      const follow=Math.max(0,(me.y+105)*zoom+Math.max(58,header-8)-floor)
      if(Math.abs(rise-follow)>h*.65)rise=follow
      else rise+=(follow-rise)*(1-Math.exp(-dt*.029))
      centerY=floor+(rise<.2?0:rise)
      grid()
      const visible=list.filter(p=>Math.abs(centerX+p.x*zoom-w*.5)<w*.5+240*zoom&&Math.abs(centerY-p.y*zoom-h*.5)<h*.5+300*zoom)
      c.save();c.beginPath();c.rect(0,0,w,centerY+1);c.clip()
      c.translate(centerX,centerY);c.scale(zoom,zoom)
      structures(tiles,visible,t)
      for(const p of visible)special(p,p.t)
      for(const p of visible)if(p!==me)fighter(p,p.t,false)
      fighter(me,t,true)
      for(const s of shots)projectile(s,t)
      particles(t);c.restore()
      const stack=[]
      for(const p of visible){
        if(centerX+p.x*zoom<0||centerX+p.x*zoom>w)continue
        if(centerY-(p.y+36)*zoom<h)label(p,t,p===me,stack)
      }
      if(list.length>1)for(const tag of edgeNames(list,centerX,centerY,zoom,w,h,header))direction(tag)
      return {left:-centerX/zoom,right:(w-centerX)/zoom,top:centerY/zoom,bottom:Math.max(0,(centerY-h)/zoom)}
    }
  }
}
