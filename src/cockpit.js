import {worlds,sub} from './universe.js'

// The metal canopy and instrument housings need only be painted on resize.
// Only the small radar redraws during flight, even on high-DPI phones.
function canopy(ctx,w,h,portrait,cx,cy,r,stick) {
  const unit=Math.min(h,w),aluminum='#95b5cb',blue='#92efff',amber='#ff8443'
  function path(points,fill,stroke,width=1){
    ctx.beginPath()
    for(let i=0;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1])
    if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.fill()}
    if(stroke){ctx.lineWidth=width;ctx.strokeStyle=stroke;ctx.stroke()}
  }
  function gradient(y1,y2,...colors){
    const g=ctx.createLinearGradient(0,y1,0,y2)
    colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c))
    return g
  }
  function rect(x,y,b,d,color){
    ctx.fillStyle=color;ctx.fillRect(x,y,b,d)
  }
  function bolt(x,y,r){
    for(const [k,c] of [[1,'#556474'],[.74,'#05080f'],[.39,'#303849']]){
      ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y,r*k,0,Math.PI*2);ctx.fill()
    }
  }
  function rail(x0,y0,x1,y1,d){
    ctx.save();ctx.translate(x0,y0)
    const dx=x1-x0,dy=y1-y0,b=Math.hypot(dx,dy)
    ctx.rotate(Math.atan2(dy,dx))
    rect(0,0,b,d,gradient(0,d,'#638299','#283744','#121b2b','#060912','#242b37','#0d131e'))
    rect(0,0,b,1,'#a4d5efbd')
    rect(0,d*.23,b,1,'#010205')
    rect(0,d*.79,b,1,'#697983')
    for(const f of [.16,.74]){
      rect(b*f,d*.26,d*1.1,d*.49,'#080b11')
      rect(b*f,d*.3,d,d*.39,'#364151')
      bolt(b*f+d*.48,d*.49,d*.135)
    }
    rect(.37*b,.04*d,.23*b,d*.083,amber)
    rect(.38*b,-d*.25,.21*b,d*.32,gradient(-d*.25,d*.07,'#ff6a1000','#ff6a104f'))
    ctx.restore()
  }
  const roof=unit*.041,side=unit*(portrait?.04:.063)
  // Two offset layers give the windscreen a recessed seal.
  const top=w*(portrait?.34:.29),join=h*(portrait?.188:.245)
  const lip=h-cy-r*(portrait?1.73:1.57),back=h-cy+r*.32
  for(const mirror of [false,true]){
    ctx.save()
    if(mirror){ctx.translate(w,0);ctx.scale(-1,1)}
    path([0,0,top+roof,0,top,roof*.45,side,join,0,join+side],gradient(0,join,'#202c39','#080b12','#172438'))
    path([0,0,top,0,side*.6,join*.88,0,join],'#080d15')
    rail(side*.37,join,top,-roof*.12,roof*.49)
    rail(0,join*.87,top*.9,-roof*.2,roof*.24)
    path([0,join-side,side*.81,join+side*.3,side*.23,h*.446,side*.78,h*.63,side*1.5,lip,0,h],'#090e18','#344558')
    path([0,join,side*.58,join+side*.38,0,h*.451],gradient(join,.5*h,'#455a73','#03060a'))
    path([0,.53*h,side*.62,.64*h,side*2.08,back,0,h],'#252f40')
    rail(side*1.66,back,-side*.12,h*.54,side*.54)
    // Sloping glare shield and cast console. Keep the centre glass clear.
    const edge=cx+r*1.22,mid=w*.5
    const y0=portrait?h-.042*unit:h*.907
    const rim=[0,lip+r*.53,cx-.94*r,lip,edge,lip,edge+.62*r,lip+.58*r,edge+1.02*r,y0,mid,y0]
    path([...rim,mid,h,0,h],gradient(lip,h,'#36495d','#0a111e','#101726','#05080d'))
    path(rim,null,'#060910',unit*.024)
    path(rim,null,'#556779',unit*.012)
    path(rim,null,aluminum,1)
    if(!mirror&&!portrait){
      // The joystick itself occupies the port console on landscape screens.
      ctx.translate(stick.x+stick.width/2,stick.y+stick.height/2)
      ctx.scale(stick.width/2,stick.width/2)
      path([-1.72,2,-1.39,-.64,-.69,-1.22,.69,-1.22,1.39,-.64,1.72,2],
        gradient(-1.2,1.1,'#53677f','#131b29','#080d18'),'#090b11',.06)
      path([-1.61,2,-1.31,-.59,-.64,-1.14,.64,-1.14,1.31,-.59,1.61,2],'#090e18','#7d92a3',.025)
      for(const side of [-1,1]){
        bolt(side*1.06,-.65,.055)
        for(let i=0;i<7;i++)rect(side*1.12,i*.091-.28,side*.14,.043,i<3?amber:'#253243')
      }
      ctx.restore()
      continue
    }
    ctx.translate(cx,h-cy);ctx.scale(r,r)
    path([-2.8,-.26,-1.16,-1.3,1.17,-1.3,1.71,-.69,2.67,4,-2.8,4],
      gradient(-1.3,2.3,'#415268','#141c29','#080c13','#191f28'),'#080d14',.085)
    path([-1.42,-.95,-1.09,-1.23,.95,-1.23,1.28,-.88,1.49,1.32,-1.48,1.32],
      '#0b1019','#586573',.022)
    path([-1.115,-1.07,1.09,-1.07,1.24,1.1,-1.23,1.1],gradient(-1,1,'#100f14','#05080e','#1d2c3e'),'#040609',.079)
    for(const sign of [-1,1]){
      bolt(sign*1.32,.88,.064)
      bolt(sign*1.18,-.96,.053)
      for(let j=0;j<9;j++)rect(1.52*sign,j*.14-.38,.245*sign,.061,j<3?amber:'#04060d')
    }
    if(!mirror){
      // Portrait screens have a separate, central stick.
      rect(-.95,-.93,1.9,1.87,'#07181f')
      for(const x of [-.45,.45]){
        for(let i=0;i<30;i++){
          const s=-2.36+i*.163
          ctx.save();ctx.translate(x,0);ctx.rotate(s)
          rect(-.022,-.38,.044,i%4?.065:.122,i<21?(i<17?blue:amber):'#354358')
          ctx.restore()
        }
        path([x-.08,.044,x+.04,-.224,x+.08,.044],blue)
        for(let k=0;k<7;k++)rect(x-.35+k*.1,.59,.076,.116,k<5?'#7bbace':'#263942')
        rect(x-.35,-.66,.68,.045,'#688b97')
      }
    }
    for(let i=0;i<8;i++){
      const x=-1.1+i*.29
      rect(x,1.2,.23,.22,'#02070c')
      rect(x+.015,1.21,.2,.142,gradient(1.21,1.35,'#465466','#0f141f'))
      rect(x+.04,1.23,.15,.042,i===2||i===3?amber:i<6?blue:'#364559')
    }
    for(let j=0;j<3;j++)path([1.49,-.94+j*.119,1.75,-.68+j*.119],null,j<2?amber:'#f7e1c4',.06)
    ctx.restore()
  }
  if(!portrait){
    const x=w*.5,y=h*.91,d=Math.min(h*.086,w*.061)
    ctx.save();ctx.translate(x,y);ctx.scale(d,d)
    path([-3,1.5,-2.63,.17,-1.97,-.23,1.97,-.23,2.63,.17,3,1.5],gradient(-.23,1,'#39506b','#080e19','#101925'),'#5c6b7a',.024)
    path([-2.56,1.22,-2.09,.02,2.09,.02,2.56,1.22],'#07121b','#030407',.075)
    for(let i=-17;i<=17;i++){
      rect(.112*i,.23,.019,i%5?.074:.148,'#699aa9')
      rect(.112*i,.71,.071,.045,Math.abs(i)<8?blue:'#224258')
    }
    path([-.11,.41,0,.26,.11,.41],amber)
    ctx.restore()
  }
}

export function instruments(canvas,scope,stick){
  const layer=canvas.getContext('2d'),screen=scope.getContext('2d')
  let w=0,h=0,dpr=0
  function resize(width,height,ratio){
    w=width;h=height;dpr=ratio
    const portrait=w/h<.94
    const r=Math.min(w*.09,h*.068),cx=portrait?.144*w:Math.min(.17*w,.245*h)
    const cy=portrait?Math.max(.105*h,.216*w):.122*h
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
    layer.setTransform(dpr,0,0,dpr,0,0)
    canopy(layer,w,h,portrait,cx,cy,r,stick.getBoundingClientRect())
    scope.width=scope.height=Math.ceil(r*2*dpr)
    scope.style.cssText='width:'+2*r+'px;right:'+(cx-r)+'px;bottom:'+(cy-r)+'px'
    screen.setTransform(scope.width/2,0,0,scope.height/2,scope.width/2,scope.height/2)
  }
  return (f,peers)=>{
    const ratio=Math.min(devicePixelRatio,2,Math.sqrt(3100000/(innerWidth*innerHeight)))
    if(w!==innerWidth||h!==innerHeight||dpr!==ratio)resize(innerWidth,innerHeight,ratio)
    const g=screen
    g.fillStyle='#06161e';g.fillRect(-1,-1,2,2)
    g.lineWidth=.019;g.strokeStyle='#204152'
    for(const v of [-.45,0,.45]){
      g.beginPath();g.moveTo(v,-.9);g.lineTo(v,.9);g.moveTo(-.9,v);g.lineTo(.9,v);g.stroke()
    }
    g.strokeStyle='#639eae';g.strokeRect(-.89,-.89,1.78,1.78)
    function beacon(p,color,r){
      const [a,,b]=sub(p,f.p)
      const scale=.8/Math.max(250,Math.hypot(a,b))
      const x=(a*Math.cos(f.yaw)+b*Math.sin(f.yaw))*scale
      const y=(b*Math.cos(f.yaw)-a*Math.sin(f.yaw))*scale
      g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill()
    }
    for(const world of worlds)beacon(world.p,world.id===f.target?'#ffb058':'#66add0',world.id===f.target?.085:.04)
    for(const peer of peers.values())if(peer.p)beacon(peer.p,'#91ffbb',.06)
    const x=0,y=0
    g.fillStyle='#bdffff';g.strokeStyle='#032a36';g.lineWidth=.027
    g.beginPath();g.moveTo(x,y-.139);g.lineTo(x+.114,y+.096);g.lineTo(x,y+.048);g.lineTo(x-.114,y+.096);g.closePath();g.fill();g.stroke()
  }
}
