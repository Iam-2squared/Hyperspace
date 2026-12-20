// Units are logical pixels. +Y points upwards. No map edges or wrap-around.
// Predict movement from a timestamped input, so idle rooms need no game loop.
export const RUN=184, STRIDE=1450, LEAP=620, SKILL=850, CHARGE=11000, REVIVE=2600
export const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(v,b))
const unit=(x,y)=>{const d=Math.hypot(x,y)||1;return [x/d,y/d]}
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
export const moves={
  attack:{reach:98,damage:12,delay:310,knock:16,duration:300},
  skill:{reach:162,damage:24,delay:405,knock:59,duration:420},
  ultimate:{reach:204,damage:45,delay:650,knock:139,duration:690}
}
export function spawn(others,t){
  const alive=others.map(p=>pose(p,t)).filter(p=>p.hp)
  if(!alive.length)return {x:0,y:0,face:1}
  const base=alive[0]
  for(let i=0;i<64;i++){
    const r=82*(1+Math.floor(i/8)),a=i*Math.PI*.25
    const point={x:Math.round(base.x+r*Math.cos(a)),y:Math.round(base.y+r*Math.sin(a)),face:Math.cos(a)>0?-1:1}
    if(alive.every(p=>distance(p,point)>58))return point
  }
  return {x:base.x-108,y:base.y,face:1}
}
export function createFighter(id,name,others,t){
  return {id,name,...spawn(others,t),t,mx:0,my:0,walkEnd:0,leap:0,force:null,
    hp:100,score:0,revive:0,safe:0,hit:0,swing:null,ready:0,skillAt:0,goldAt:t+CHARGE}
}
export function height(p,t){
  const u=clamp((t-p.leap)/LEAP)
  return p.leap&&p.hp?344*u*(1-u):0
}
const travel=(f,t)=>1-(1-clamp((t-f.t)/f.ms))**3
// Both the authoritative world and the local renderer integrate exactly the same curve.
export function pose(p,t){
  if(p.revive&&t>=p.revive){
    return {...p,x:p.home.x,y:p.home.y,face:p.home.face,hp:100,home:null,revive:0,safe:p.revive+1400,
      mx:0,my:0,force:null,leap:0,swing:null,hit:0,walkEnd:0,t}
  }
  const dt=Math.max(0,Math.min(p.walkEnd,t)-p.t)*RUN/1000
  const f=p.force, k=f?travel(f,t)-travel(f,p.t):0
  const walking=p.walkEnd>t
  return {...p,x:p.x+p.mx*dt+(f?f.x*k:0),y:p.y+p.my*dt+(f?f.y*k:0),
    force:f&&t<f.t+f.ms?f:null,mx:walking?p.mx:0,my:walking?p.my:0,t}
}
function shove(p,x,y,amount,ms,t){
  p.force={x:x*amount,y:y*amount,ms,t}
}
export function steer(p,mx,my,t){
  if(!p.hp)return
  const divisor=Math.max(1,Math.hypot(mx,my))
  p.mx=mx/divisor;p.my=my/divisor;p.walkEnd=t+STRIDE
  if(Math.abs(p.mx)>.12)p.face=Math.sign(p.mx)
}
export function begin(p,kind,others,t){
  if(!p.hp)return false
  if(kind==='jump'){
    if(p.leap&&t-p.leap<LEAP+65)return false
    p.leap=t
    return true
  }
  if(!Object.hasOwn(moves,kind)||t<p.ready||(kind!=='attack'&&t<p.skillAt)||
     (kind==='ultimate'&&t<p.goldAt))return false
  const def=moves[kind]
  let [ax,ay]=p.mx||p.my?unit(p.mx,p.my):[p.face,0]
  let closest=def.reach+24
  for(const q of others){
    if(q.id===p.id||!q.hp)continue
    const d=distance(p,q)
    if(d>=closest||d<=.01)continue
    const [x,y]=unit(q.x-p.x,q.y-p.y)
    if((p.mx||p.my)&&p.mx*x+p.my*y<-.3)continue
    closest=d;ax=x;ay=y
  }
  if(Math.abs(ax)>.08)p.face=Math.sign(ax)
  const combo=kind==='attack'&&p.swing?.kind==='attack'&&t-p.swing.t<710?(p.swing.combo+1)%3:0
  p.swing={kind,t,ax,ay,combo}
  p.safe=0;p.ready=t+def.delay+(combo===2?85:0)
  if(kind!=='attack')p.skillAt=t+SKILL
  if(kind==='ultimate')p.goldAt=t+CHARGE
  if(kind==='skill')shove(p,ax,ay,85,204,t)
  return true
}
export function strike(p,others,t){
  const {kind,ax,ay,combo}=p.swing,def=moves[kind],hits=[]
  for(const q of others){
    const d=distance(p,q)
    if(!q.hp||q.safe>t||q.id===p.id||d>def.reach)continue
    const [vx,vy]=d>.01?unit(q.x-p.x,q.y-p.y):[ax,ay]
    if(kind!=='ultimate'&&((d>23&&vx*ax+vy*ay<(kind==='skill'?.63:.17))||Math.abs(height(q,t)-height(p,t))>48))continue
    const amount=Math.min(q.hp,def.damage+(combo===2?6:0))
    q.hp-=amount;q.hit=t
    shove(q,vx,vy,def.knock*(combo===2?2.6:1),kind==='ultimate'?330:180,t)
    if(!q.hp){
      q.mx=q.my=q.leap=q.walkEnd=0;q.swing=null;q.revive=t+REVIVE
      q.home=spawn([p,...others.filter(r=>r.id!==q.id)],t)
      p.score++
    }
    hits.push({id:q.id,x:q.x,y:q.y,z:height(q,t),amount,ko:!q.hp})
  }
  if(hits.length&&kind!=='ultimate')p.goldAt=Math.max(t,p.goldAt-1000)
  return hits
}
export function validCommand(m){
  if(!m||typeof m!=='object'||!Number.isSafeInteger(m.n)||m.n<1)return false
  if(m.a==='move')return Number.isFinite(m.x)&&Number.isFinite(m.y)&&Math.abs(m.x)<=1&&Math.abs(m.y)<=1
  return ['attack','jump','skill','ultimate','practice'].includes(m.a)
}
