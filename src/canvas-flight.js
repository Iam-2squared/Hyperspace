import {random} from './flight.js'
import {worlds,forward,dist,sub,colors,clamp} from './universe.js'

export function canvasFlight(canvas){
  const ctx=canvas.getContext('2d')
  const rng=random(449),stars=[],images=new Map()
  function texture(id){
    if(!images.has(id)){
      const img=new Image()
      img.src='/'+id+'.webp'
      images.set(id,img)
    }
    return images.get(id)
  }
  const scout=texture('scout'),dust=texture('dust'),sprite=texture('kestrel')
  // Cache each livery once on devices with no WebGL. Keep the engine and
  // metal pixels from the original render, tint only the orange paint.
  const variants=[sprite]
  function ship(color=0){
    if(variants[color])return variants[color]
    const c=document.createElement('canvas')
    c.width=sprite.naturalWidth;c.height=sprite.naturalHeight
    const g=c.getContext('2d')
    g.drawImage(sprite,0,0)
    const frame=g.getImageData(0,0,c.width,c.height),pixels=frame.data
    const rgb=colors[color].slice(1).match(/../g).map(n=>parseInt(n,16))
    for(let i=0;i<pixels.length;i+=4){
      const r=pixels[i],highest=Math.max(pixels[i+1],pixels[i+2])
      if(r-highest<20||r<highest*1.28)continue
      const shade=Math.min(pixels[i+1],pixels[i+2])*.45
      for(let k=0;k<3;k++)pixels[i+k]=shade+(r-shade)*rgb[k]/255
    }
    g.putImageData(frame,0,0)
    return variants[color]=c
  }
  for(let i=0;i<12200;i++){
    const v=forward(rng()*6.283,Math.asin(rng()*2-1))
    stars.push([v,.5+rng()**8*1.7,rng()*.85+.15])
  }
  let w=0,h=0,F,yaw,pitch,eye
  function project(p,star=false){
    const [dx,dy,dz]=star?p:sub(p,eye)
    const x=dx*Math.cos(yaw)+dz*Math.sin(yaw),a=dx*Math.sin(yaw)-dz*Math.cos(yaw)
    const y=dy*Math.cos(pitch)-a*Math.sin(pitch),z=a*Math.cos(pitch)+dy*Math.sin(pitch)
    return z>0?{x:w*.5+F*x/z,y:h*.5-F*y/z,z}:{x:w*(x<0?-1:2),y:h/2,z}
  }
  function orb(o,x,y,r){
    const rw=r*(o.ring?2.56:1.28),rh=r*1.28
    if(x+rw<0||x-rw>w||y+rh<0||y-rh>h)return
    if(r>=6){
      const picture=texture(o.id)
      if(picture.naturalWidth){
        if(o.kind===3){
          const halo=ctx.createRadialGradient(x,y,r*.88,x,y,4*r)
          halo.addColorStop(0,'#ffd080b8');halo.addColorStop(.21,'#ff8e2870');halo.addColorStop(1,'#ff671000')
          ctx.fillStyle=halo;ctx.fillRect(x-4*r,y-4*r,8*r,8*r)
        }
        ctx.drawImage(picture,x-rw,y-rh,rw*2,rh*2)
        return
      }
    }
    ctx.save()
    ctx.translate(x,y)
    if(o.ring){
      ctx.save();ctx.rotate(-.35*o.ring)
      for(let i=1.3;i<2.37;i+=.013){
        ctx.strokeStyle=o.light;ctx.lineWidth=r*.013;ctx.globalAlpha=.26+.15*Math.sin(i*123)
        ctx.beginPath();ctx.ellipse(0,0,r*i,r*.24*i,0,0,6.29);ctx.stroke()
      }
      ctx.restore()
    }
    const g=ctx.createRadialGradient(-r*.56,-r*.62,0,0,0,r*1.04)
    for(const [a,c] of [[0,o.light],[.27,o.color],[.70,'#101c36'],[.95,'#04091a'],[1,o.color]])g.addColorStop(a,c)
    ctx.fillStyle=g;ctx.shadowBlur=24;ctx.shadowColor=o.color
    ctx.beginPath();ctx.arc(0,0,r,0,6.29);ctx.fill();ctx.restore()
  }
  return {project,soften(){},frame(s,time,peers){
    if(w!==innerWidth||h!==innerHeight){
      w=innerWidth;h=innerHeight;const d=Math.min(devicePixelRatio,1.6)
      canvas.width=w*d;canvas.height=h*d;ctx.setTransform(d,0,0,d,0,0)
    }
    const mobile=w/h<.94
    yaw=s?.yaw||0;pitch=s?.pitch||0;eye=s?.p||[0,0,0];F=h*(mobile?.673:.94)
    const sky=ctx.createLinearGradient(0,0,w,h)
    sky.addColorStop(0,'#040810');sky.addColorStop(.57,'#0e1c36');sky.addColorStop(1,'#030815')
    ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);ctx.fillStyle='#d3eeff'
    if(dust.naturalWidth){
      const span=Math.max(w,F*Math.PI*2)
      const x=w*.5-span*(.75+yaw/(Math.PI*2))
      const y=clamp(h*.5-span*(.25-pitch/(Math.PI*2)),h-span*.5,0)
      for(let i=-1;i<=1;i++)ctx.drawImage(dust,x+span*i,y,span+.5,span*.5)
    }
    for(const [p,r,a] of stars){
      const {x,y,z}=project(p,true)
      if(z>0&&x>=0&&y>=0&&x<=w&&y<=h){ctx.globalAlpha=a;ctx.fillRect(x,y,r,r)}
    }
    ctx.globalAlpha=1
    if(!s){
      orb(worlds[1],w*(mobile?.128:.484),h*(mobile?.196:.136),h*(mobile?.038:.044))
      orb(worlds[0],w*(mobile?.715:.765),h*(mobile?.158:.396),mobile?Math.min(h*.254,w*.48):Math.min(h*.392,w*.245))
      if(scout.naturalWidth){
        const width=mobile?Math.min(w*1.03,h*.68):Math.min(h*1.02,w*.55)
        const x=w*(mobile?.438:.673),y=h*(mobile?(h<625?.245:.281):.61)+Math.sin(time*.58)*h*.004
        ctx.drawImage(scout,x-width*.5,y-width*.308,width,width*.616)
        return
      }
    }else for(const o of [...worlds].sort((a,b)=>dist(b.p,eye)-dist(a.p,eye))){
      const {x,y,z}=project(o.p)
      if(z>0&&z>o.r*.32)orb(o,x,y,Math.min(F*o.r/z,h*1.4))
    }
    if(sprite.naturalWidth){
      for(const peer of peers.values())if(peer.p){
        const {x,y,z}=project(peer.p),u=Math.min(85,F*.76/z)
        if(z>.5)ctx.drawImage(ship(peer.color),x-u*.5,y-u*.31,u,u*.62)
      }
      if(!s?.pilot){
        const width=Math.min(w*(s?.46:.68),h*(s?.52:.74))
        ctx.save();ctx.translate(w*(s?.5:mobile?.38:.68),h*(s?.68:mobile?.275:.62))
        ctx.rotate(s?s.bank*.5:-.29)
        ctx.drawImage(ship(s?.color),-width*.5,-width*.31,width,width*.62);ctx.restore()
      }
    }
  }}
}
