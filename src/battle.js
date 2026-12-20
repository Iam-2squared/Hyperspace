// Side view. X is the horizontal position, Y is the height of the feet above
// the one ground line. The room never accepts positions from the client.
export const RUN=184, STRIDE=1450, LEAP=620, SKILL=850, CHARGE=11000, REVIVE=2600
export const GROUND=0, APEX=96, CELL=32
export const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(v,b))
export const distance=(a,b)=>Math.abs(a.x-b.x)
export const moves={
  attack:{reach:98,damage:12,delay:310,knock:16,duration:300},
  skill:{reach:162,damage:24,delay:405,knock:59,duration:420},
  ultimate:{reach:204,damage:45,delay:650,knock:139,duration:690}
}
export function spawn(others,t){
  const alive=others.map(p=>pose(p,t)).filter(p=>p.hp)
  if(!alive.length)return {x:0,y:GROUND,face:1}
  const origin=Math.round(alive[0].x)
  for(let slot=1; ;slot++){
    for(const side of [1,-1]){
      const x=origin+side*slot*82
      if(alive.every(p=>Math.abs(p.x-x)>58))return {x,y:GROUND,face:-side}
    }
  }
}
export function createFighter(id,name,others,t){
  return {id,name,...spawn(others,t),t,mx:0,walkEnd:0,leap:null,force:null,
    hp:100,score:0,revive:0,safe:0,hit:0,swing:null,ready:0,skillAt:0,goldAt:t+CHARGE}
}
// A bounded parabola is deterministic across frame rates and long pauses.
// Sampling at either endpoint is exactly ground level, even after a KO.
function footY(p,t){
  if(p.leap==null||t<=p.leap||t>=p.leap+LEAP)return GROUND
  const u=(t-p.leap)/LEAP
  return GROUND+4*APEX*u*(1-u)
}
const travel=(f,t)=>1-(1-clamp((t-f.t)/f.ms))**3
export function pose(p,t){
  if(p.revive&&t>=p.revive){
    return {...p,x:p.home.x,y:GROUND,face:p.home.face,hp:100,home:null,revive:0,safe:p.revive+1400,
      mx:0,force:null,leap:null,swing:null,hit:0,walkEnd:0,t}
  }
  const dt=Math.max(0,Math.min(p.walkEnd,t)-p.t)*RUN/1000
  const f=p.force,k=f?travel(f,t)-travel(f,p.t):0
  return {...p,x:p.x+p.mx*dt+(f?f.x*k:0),y:footY(p,t),
    force:f&&t<f.t+f.ms?f:null,mx:p.walkEnd>t?p.mx:0,t}
}
function shove(p,x,ms,t){p.force={x,ms,t}}
export function steer(p,mx,t){
  if(!p.hp)return
  p.mx=clamp(mx,-1,1);p.walkEnd=t+STRIDE
  if(Math.abs(p.mx)>.12)p.face=Math.sign(p.mx)
}
export function begin(p,kind,others,t){
  if(!p.hp)return false
  if(kind==='jump'){
    if(p.leap!=null&&t-p.leap<LEAP+65)return false
    p.leap=t
    return true
  }
  if(!Object.hasOwn(moves,kind)||t<p.ready||(kind!=='attack'&&t<p.skillAt)||
     (kind==='ultimate'&&t<p.goldAt))return false
  const def=moves[kind]
  // At rest, face the closest opponent in striking range. Running commits
  // the player to the chosen direction, even as the opponent jumps over.
  let face=p.face,closest=def.reach+1
  for(const q of others){
    if(q.id===p.id||!q.hp||Math.abs(q.y-p.y)>48)continue
    const d=distance(p,q)
    if(d>=closest||d<.01)continue
    const side=Math.sign(q.x-p.x)
    if(p.mx&&side!==p.face)continue
    closest=d;face=side
  }
  p.face=face
  const combo=kind==='attack'&&p.swing?.kind==='attack'&&t-p.swing.t<710?(p.swing.combo+1)%3:0
  p.swing={kind,t,face,combo}
  p.safe=0;p.ready=t+def.delay+(combo===2?85:0)
  if(kind!=='attack')p.skillAt=t+SKILL
  if(kind==='ultimate')p.goldAt=t+CHARGE
  if(kind==='skill')shove(p,face*85,204,t)
  return true
}
export function strike(p,others,t){
  const {kind,face,combo}=p.swing,def=moves[kind],hits=[]
  for(const q of others){
    if(!q.hp||q.safe>t||q.id===p.id)continue
    const gap=q.x-p.x,dy=q.y-p.y
    if(kind==='ultimate'){
      if(Math.hypot(gap,dy)>def.reach)continue
    }else if(gap*face<0||Math.abs(gap)>def.reach||Math.abs(dy)>48)continue
    const amount=Math.min(q.hp,def.damage+(combo===2?6:0))
    q.hp-=amount;q.hit=t
    shove(q,(Math.sign(gap)||face)*def.knock*(combo===2?2.6:1),kind==='ultimate'?330:180,t)
    if(!q.hp){
      q.mx=q.walkEnd=0;q.swing=null;q.revive=t+REVIVE
      // Account for a pending dash or knockback before choosing a free slot.
      q.home=spawn([p,...others.filter(r=>r.id!==q.id)],q.revive)
      p.score++
    }
    hits.push({id:q.id,x:q.x,y:q.y,amount,ko:!q.hp})
  }
  if(hits.length&&kind!=='ultimate')p.goldAt=Math.max(t,p.goldAt-1000)
  return hits
}
export function validCommand(m){
  if(!m||typeof m!=='object'||!Number.isSafeInteger(m.n)||m.n<1)return false
  if(m.a==='move')return Number.isFinite(m.x)&&Math.abs(m.x)<=1&&m.y===undefined
  return ['attack','jump','skill','ultimate','practice'].includes(m.a)
}
